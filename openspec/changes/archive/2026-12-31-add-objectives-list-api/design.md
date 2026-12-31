# Design

## Context

Motivación en `proposal.md`. `PrismaObjectiveRepository` obtiene los contadores de un único método, `countsFor`, que devuelve tres ceros (change `add-objectives-create-update-api`, decisiones 6 y 7). La tabla `task` y su índice por `objective_id` existen desde E4-1.1. `ObjectiveWithCounts` y `ObjectiveSchema` ya llevan `counts`.

## Goals / Non-Goals

**Goals:** una sola definición de los contadores para la lista y la edición; número fijo de consultas, sea cual sea el número de objetivos.

**Non-Goals:** paginar, filtrar por estado o guardar los contadores (modelo de datos: "lo derivable no se guarda").

## Decisions

### 1. Lista en el puerto y caso de uso mínimo

`ObjectiveRepository` añade `list(userId): Promise<ObjectiveWithCounts[]>`. `ListObjectives.execute({ userId })` devuelve esa lista; el controlador la envuelve en `{ items }`, que es forma del contrato y no del dominio. `ObjectiveListSchema` se añade a `@diario/shared/contracts` y solo lo usan `interface/` y la web.

El orden es `createdAt` ascendente y después `id` ascendente. `created_at` tiene precisión de milisegundos, así que dos altas pueden coincidir; el `id` no tiene significado, pero hace el orden estable. Ambas claves cumplen la norma de no ordenar por textos (modelo de datos §7.3).

### 2. Contadores con `groupBy`, en una consulta

Un método privado sustituye a `countsFor`:

- `task.groupBy({ by: ["objectiveId", "status", "isAchievement"], where: { userId, objectiveId }, _count: { _all: true } })`, y suma los grupos de cada objetivo en memoria (como máximo seis: tres estados por dos marcas).
- La lista lo llama una vez con `objectiveId: { not: null }`: dos consultas en total. La edición, con el `id` editado.
- Un objetivo sin grupos lleva tres ceros.

No toca `entry` ni `entry_item`, así que las fechas de las entradas no pueden influir ni duplicar tareas (criterio 6).

Alternativas descartadas:

- **`$queryRaw` con `count(*) FILTER`**, la forma que describe el modelo de datos §3.4: da el mismo resultado, pero sin tipos y con SQL a mano, sin ventaja a la escala de RNF-3 (600 tareas).
- **`_count` de la relación:** solo admite un recuento por relación, y hacen falta tres.
- **Llamar a `countsFor` por objetivo:** N+1.
- **Cargar las tareas con `include`:** trae filas enteras para contarlas.

### 3. El alta no consulta los contadores

Un objetivo recién creado no puede tener tareas, así que `create` devuelve ceros sin consultar. Además, si esa consulta fallara tras guardar, el alta respondería `500` y un reintento duplicaría el objetivo. En la edición ese fallo es inocuo: repetirla deja el mismo resultado.

### 4. Tests

- **Contrato** (repositorio en memoria): forma, orden de la respuesta, `401`, ausencia de `X-Client-Date` y ejemplo del criterio 5. El doble pasa a guardar tareas y deriva de ellas los contadores, para que el ejemplo se prepare con T-001, T-002 y T-003 en el propio test.
- **Integración** (PostgreSQL real): es la que prueba el cálculo. Incluye el ejemplo del criterio 5 también de extremo a extremo por HTTP, porque el doble no prueba la consulta.
- **Aislamiento:** `expectUnchanged` sobre `GET /api/objectives`. Se conserva la comparación de la fila con Prisma, porque la lista no expone `updated_at`.

### OWASP Top 10 (ADR-0002)

| Categoría                        | En este change                                                                                                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01 Control de acceso            | `userId` sale solo de la sesión (`@CurrentUserId()`); las dos consultas filtran por `user_id`. La foránea compuesta impide además vincular tareas ajenas. Tests de aislamiento y `401` |
| A02 Criptografía                 | Sin cambios                                                                                                                                                                            |
| A03 Inyección                    | Consultas de Prisma, sin SQL a mano; la operación no lee ningún dato de la petición                                                                                                    |
| A04 Diseño inseguro              | Dos consultas fijas, sin N+1. Sin paginación, según el contrato; el volumen es el de RNF-3                                                                                             |
| A05 Configuración                | Ruta protegida por el `SessionGuard` global; no se usa `@Public()`                                                                                                                     |
| A06 Componentes                  | Sin dependencias nuevas                                                                                                                                                                |
| A07 Autenticación                | Sin cambios                                                                                                                                                                            |
| A08 Integridad                   | Lectura sin efectos; los contadores se calculan y nunca se aceptan del cliente                                                                                                         |
| A09 Registro                     | Sin registros nuevos; los errores de la base siguen saliendo sin contenido                                                                                                             |
| A10 Peticiones del lado servidor | No aplica                                                                                                                                                                              |

## Risks / Trade-offs

- [Los objetivos y los contadores se leen en dos consultas: una escritura simultánea de la misma usuaria puede dejar una respuesta con contadores de un instante posterior] → Se acepta: la siguiente lectura lo corrige y no se guarda nada.
- [El filtro por `user_id` de los contadores no se puede probar con una tarea ajena vinculada, porque la base la rechaza] → Es defensa en profundidad; los tests comprueban que las tareas de una usuaria no alteran la lista de la otra.
