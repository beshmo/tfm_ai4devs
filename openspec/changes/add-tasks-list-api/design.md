# Design

## Context

Motivación en `proposal.md`. Las tablas existen desde E4-1.1, y sus claves foráneas compuestas `(x_id, user_id)` garantizan que una tarea solo se une a objetivos, competencias y entradas de su usuaria. No hay todavía ningún código de dominio de tareas. `GET /api/objectives` (E5-1.3) es el modelo de estructura: puerto, caso de uso, repositorio de Prisma y controlador que envuelve en `{ items }`.

## Goals / Non-Goals

**Goals:** número fijo de consultas, sea cual sea el número de tareas; regla de orden de RF-20 probada sin base de datos; ningún formato `T-NNN` ni fecha con hora fuera de su sitio.

**Non-Goals:** entidad `Task` de escritura, lectura de un `T-NNN` recibido, filtros y paginación.

## Decisions

### 1. Tipos compartidos

- **`TaskStatus`** (`packages/shared/src/kernel/task-status.ts`): la constante `TASK_STATUSES` (`["IN_PROGRESS", "PAUSED", "COMPLETED"] as const`) y el tipo derivado de ella. Es la única definición (arquitectura §7).
- **`contracts/tasks.ts`**: `TaskSchema` y `TaskListSchema`, estrictos. El estado es `z.enum(TASK_STATUSES)`; las fechas, texto que `CalendarDate.fromIso` acepta, y el código, el patrón de `openapi.yaml`. Es una comprobación del contrato, no una segunda forma de crear códigos.
- El enum de Prisma es la representación en la base: un test comprueba que sus valores son los de `TASK_STATUSES`.

### 2. Dominio: `TaskCode`, `TaskWithActivity` y el orden

En `apps/api/src/domain/task/`:

- **`TaskCode`**: _value object_ inmutable creado con `TaskCode.fromNumber(n)`, que rechaza lo que no sea un entero mayor que cero. Tiene `toString()` (`T-003`) y `compareTo()`, que compara **números**: como texto, `T-1000` iría antes que `T-999`. No interpreta códigos recibidos: ninguna ruta los recibe aún, y lo añadirá la primera que use `/tasks/{code}`.
- **`TaskWithActivity`**: modelo de lectura con los campos de `Task` en tipos del dominio (`TaskCode`, `TaskStatus`, `CalendarDate`). Se llama así, como `ObjectiveWithCounts`, para no ocupar el nombre de la entidad `Task` de E2-1.2.
- **`compareByActivity(a, b)`**: la regla de RF-20. Es un orden total, porque el número no se repite en una usuaria.
- **`TaskRepository.list(userId): Promise<TaskWithActivity[]>`**: el puerto declara que no garantiza ningún orden.

`ListTasks.execute({ userId })` pide la lista y la ordena con `compareByActivity`.

**Por qué el orden está en el dominio y no en un `ORDER BY`:** es una regla de negocio con desempates, y así los tests unitarios y de contrato de los criterios 3 a 5 prueban el código real y no el doble del repositorio. Además, Prisma no puede ordenar por el máximo de un campo de una relación. Ordenar 600 tareas (RNF-3) en memoria no tiene coste apreciable. Se mantiene la norma del modelo de datos §7.3: solo se ordena por fechas y números, nunca por textos.

### 3. Lectura con Prisma tipado, en seis consultas como máximo

`PrismaTaskRepository.list` hace un único `task.findMany({ where: { userId }, select })` que incluye:

- `objective`: `id`, `title` y `archivedAt`; `archived` es `archivedAt !== null`, como en objetivos.
- `skills`: `orderBy: [{ position: "asc" }, { skillId: "asc" }]` y el `name` de la competencia. La base permite dos vínculos con la misma `position`; `skillId` no tiene significado, pero hace el orden estable sin comparar textos.
- `items`: solo `entry.entryDate`. El adaptador calcula de ellas el máximo y el recuento. `UNIQUE (entry_id, task_id)` garantiza que un elemento equivale a una entrada.

Prisma emite una consulta por tabla (`task`, `objective`, `task_skill`, `skill`, `entry_item`, `entry`): **seis, sin N+1**. Se ha comprobado con Prisma 6.19 y los datos de la semilla: seis consultas con una tarea y con cinco. Son menos cuando una relación está vacía para todas las tareas, así que el test de consultas compara conjuntos con todas las relaciones presentes. También se ha comprobado que las uniones filtran por `(id, user_id)`, y no solo por `id`.

Alternativas descartadas:

- **`$queryRaw` con `LEFT JOIN`, `max` y `count`**, la forma que describe el modelo de datos §7.3: evita traer las fechas de los elementos, pero deja sin tipos una consulta escrita a mano y necesita aun así leer objetivos y competencias aparte. A la escala de RNF-3 (300 entradas) no compensa; es el mismo criterio que en E5-1.3. Si el volumen creciera, el cambio queda dentro del adaptador.
- **`groupBy` sobre `entry_item`**: da el recuento, pero no el máximo de `entry.entry_date`, que está en otra tabla.
- **Una consulta por tarea**: N+1.

### 4. De `@db.Date` a `CalendarDate`

Prisma devuelve una columna `date` como un `Date` a las 00:00 **UTC**. Una función de infraestructura, `toCalendarDate(date)` (`infrastructure/persistence/calendar-date-column.ts`), toma la parte de fecha de `toISOString()`, que siempre es UTC, y la pasa a `CalendarDate.fromIso`. Los métodos locales (`getDate()`) darían el día anterior en zonas al oeste de UTC. Es el único punto que convierte, para `completed_on` y `entry_date`, y lo reutilizarán las historias siguientes. El máximo se calcula ya con `CalendarDate.compareTo`.

La prohibición de `toISOString()` de la web se refiere a obtener "hoy" a partir de la hora actual, que es otro caso.

### 5. Interfaz

`TasksController` (`@Controller("tasks")`, `@Get()`) recibe solo `@CurrentUserId()`, llama a `ListTasks` y convierte cada tarea en el DTO **campo a campo**: los códigos y las fechas pasan a texto, y ningún dato interno puede salir por añadirse al dominio. `TasksModule` construye el caso de uso con `useFactory`; `TASK_REPOSITORY` se declara en el `PersistenceModule` global.

**Parámetros de consulta:** el controlador no los lee, así que se ignoran todos y se responde la lista completa, como hace hoy `GET /api/objectives`. Vale también para los de S2, aunque `openapi.yaml` ya los describe: el ticket los deja fuera. Hasta E4-5, `?status=PAUSED` devuelve todas las tareas y nunca `400`. Rechazarlos exigiría una validación que E4-5 tendría que sustituir, y ningún cliente los envía.

### 6. Tests

- **Unitarios:** `TaskStatus`, `TaskCode`, `compareByActivity`, `ListTasks`, `toCalendarDate` y los esquemas.
- **Contrato:** el doble `InMemoryTaskRepository` guarda tareas y entradas y deriva de ellas la actividad. Devuelve las tareas en el orden en que se añadieron, para que el orden lo ponga siempre `ListTasks`. Los ejemplos de los criterios 2 a 6 se preparan en el propio test.
- **Integración:** es la que prueba el cálculo sobre PostgreSQL, y el ejemplo de los criterios también por HTTP.
- **Aislamiento:** la API no tiene aún escrituras de tareas, así que `expectUnchanged` usa como acción ajena la edición de un objetivo vinculado a una tarea de la otra usuaria: si funcionara, cambiaría `objective.title` en su lista. Como las dos usuarias tienen T-001, los tests comparan títulos y no solo códigos.

### OWASP Top 10 (ADR-0002)

| Categoría                        | En este change                                                                                                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A01 Control de acceso            | `userId` sale solo de la sesión (`@CurrentUserId()`) y el puerto lo exige; la consulta filtra por `user_id` y las relaciones se unen por `(id, user_id)`. Tests de `401` y de aislamiento                                |
| A02 Criptografía                 | Sin cambios                                                                                                                                                                                                              |
| A03 Inyección                    | Consultas de Prisma, sin SQL a mano; la operación no lee ningún dato de la petición. `evidence` sale como texto en JSON; pintarlo sin riesgo es de la interfaz                                                           |
| A04 Diseño inseguro              | Número fijo de consultas, sin N+1. Sin paginación, según el contrato; el volumen es el de RNF-3                                                                                                                          |
| A05 Configuración                | Ruta protegida por el `SessionGuard` global, sin `@Public()`; los identificadores internos de tareas, entradas y competencias no salen: el DTO se construye campo a campo y los tests lo validan con un esquema estricto |
| A06 Componentes                  | Sin dependencias nuevas                                                                                                                                                                                                  |
| A07 Autenticación                | Sin cambios                                                                                                                                                                                                              |
| A08 Integridad                   | Lectura sin efectos; la actividad y el recuento se calculan, no se guardan ni se aceptan del cliente                                                                                                                     |
| A09 Registro                     | Sin registros nuevos; los errores de la base siguen saliendo sin contenido                                                                                                                                               |
| A10 Peticiones del lado servidor | El servidor no visita los enlaces de `evidence`                                                                                                                                                                          |

## Risks / Trade-offs

- [Las seis consultas no comparten una instantánea: si otra pestaña escribe en ese momento, la respuesta puede mezclar dos instantes o, si borra una fila ya referida, fallar con `500`] → Se acepta con una sola usuaria y sin escrituras de tareas todavía: no se guarda nada y la siguiente lectura lo corrige. Si llegara a molestar, basta una transacción `REPEATABLE READ` en el adaptador.
- [Se leen las fechas de todos los elementos para quedarse con una y un recuento] → Son unas pocas filas por entrada, con dos columnas útiles; ver la alternativa de la decisión 3.
- [Un cliente que use los filtros de `openapi.yaml` antes de E4-5 recibe la lista completa sin aviso] → La spec lo fija de forma explícita y E4-5 cambiará ese requisito.
