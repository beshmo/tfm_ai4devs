# Tasks

Criterios heredados de [E4-1](../../../../docs/backlog/E4-seguimiento-de-tareas/us-lista-de-tareas.md), en su parte de servidor:

| Criterio o DoD                                               | Tareas        |
| ------------------------------------------------------------ | ------------- |
| 1 · Datos de cada fila (y resto de campos de `Task`)         | 1.3, 3.1, 4.1 |
| 2 · Última actividad (T-003 → 2026-03-22)                    | 3.1, 4.1, 5.1 |
| 3 · Orden por actividad (T-003, T-002, T-001)                | 2.1, 3.1, 5.1 |
| 4 · Empate (T-005 antes que T-009)                           | 2.1, 3.1, 5.1 |
| 5 · Sin entradas al final (T-008 antes que T-010)            | 2.1, 3.1, 5.1 |
| 6 · Número de entradas                                       | 3.1, 4.1, 5.1 |
| 9 · Privacidad                                               | 3.1, 4.1, 5.1 |
| DoD: `401` sin sesión                                        | 3.1           |
| DoD: `TaskStatus` en `packages/shared` y `TaskCode` canónico | 1.1, 2.1      |

Los tests se escriben antes y se ven fallar. Los de integración se pueden ejecutar con `make test-integration-ci`, que no toca la base de desarrollo ni necesita `.env`.

## 1. Tipos compartidos (TDD)

- [x] 1.1 Escribir `apps/api/test/shared/task-status.spec.ts`: `TASK_STATUSES` contiene exactamente `IN_PROGRESS`, `PAUSED` y `COMPLETED`. Añadir a `apps/web/src/shared-package.test.ts` que la web lo carga desde `@diario/shared/kernel`. Verificación: `make test` falla porque no existe.
- [x] 1.2 Implementar `packages/shared/src/kernel/task-status.ts` y exportarlo en el índice de `kernel` (diseño, decisión 1). Actualizar los textos que dicen que `kernel` solo tiene hoy `CalendarDate`: `CLAUDE.md` y `docs/arquitectura.md` §7. Verificación: `make test`, `make lint` y `make typecheck` en verde.
- [x] 1.3 Escribir `apps/api/src/interface/tasks/task-contracts.spec.ts`:
  - `TaskSchema` acepta el ejemplo de `openapi.yaml` y una tarea con `null` en todos los campos que lo admiten.
  - Rechaza la falta de cada campo obligatorio; propiedades de más (`id`, `userId`), también en `objective`; un estado desconocido; los códigos `T-3`, `T-000`, `T-0003` y `t-003`; fechas inexistentes o con hora; `entryCount` negativo o decimal.
  - Acepta `T-001`, `T-999` y `T-1042`.
  - `TaskListSchema` acepta `items` vacío y con tareas, y rechaza su ausencia y propiedades de más.

  Verificación: `make test` falla porque faltan los esquemas.

- [x] 1.4 Implementar `packages/shared/src/contracts/tasks.ts`, con el estado construido a partir de `TASK_STATUSES` y las fechas validadas con `CalendarDate`, y exportarlo en el índice. Verificación: `make test`, `make lint` y `make typecheck` en verde.

## 2. Dominio y caso de uso (TDD)

- [x] 2.1 Escribir los tests unitarios:
  - `domain/task/task-code.spec.ts`: 1, 3, 42, 999, 1000 y 1042 dan `T-001`, `T-003`, `T-042`, `T-999`, `T-1000` y `T-1042`; rechaza 0, negativos, decimales y `NaN`; `T-999` es menor que `T-1000`, y dos códigos del mismo número son iguales al comparar.
  - `domain/task/task-with-activity.spec.ts`, `compareByActivity`: ejemplos de los criterios 3, 4 y 5, y T-999 antes que T-1000 con la misma fecha y sin entradas.
  - `application/tasks/list-tasks.spec.ts`, con el doble `test/support/in-memory-task-repository.ts` (diseño, decisión 6): devuelve solo las tareas de la usuaria indicada, en el orden de RF-20 aunque el repositorio las dé en otro; `[]` si no tiene.

  Verificación: `make test` falla porque faltan el dominio y el caso de uso.

- [x] 2.2 Implementar `TaskCode`, `TaskWithActivity`, `compareByActivity`, el puerto `TaskRepository` y `ListTasks` (diseño, decisión 2). Verificación: `make test` y `make lint` en verde, con `domain` y `application` sin imports de `@nestjs/*`, `@prisma/client`, `zod` ni `contracts`.

## 3. Ruta (TDD)

- [x] 3.1 Escribir `apps/api/test/tasks.e2e-spec.ts`, con las tareas y entradas preparadas en cada test:
  - `200` conforme a `TaskListSchema` y sin `X-Client-Date`; tareas en los tres estados; una tarea completa y otra solo con los datos obligatorios, comparadas enteras; objetivo archivado; `{"items": []}`.
  - Criterios 2 y 3: T-001, T-002 y T-003 en el orden T-003, T-002, T-001, con `lastActivityOn` de T-003 `2026-03-22`.
  - Criterios 4 y 5: T-005, T-009, T-008 y T-010 en ese orden, las dos últimas con `lastActivityOn` `null` y `entryCount` 0.
  - Criterio 6: `entryCount` 2, 1 y 0, con una entrada que menciona varias tareas.
  - `?status=PAUSED&q=x&unknown=1` da la misma respuesta que sin parámetros.
  - Sin tareas de otra usuaria, aunque se indique su `id` en la consulta o en una cabecera; `401` sin sesión y sin datos.

  Verificación: `make test` falla con `404` en la ruta.

- [x] 3.2 Implementar `TasksController`, `TasksModule`, `TASK_REPOSITORY` y su registro en `PersistenceModule` y `AppModule` (diseño, decisión 5). `PrismaTaskRepository.list` solo se declara, para que compile, y lanza un error hasta la tarea 4.2. Verificación: `make test`, `make lint` y `make typecheck` en verde, incluido `session-guard.e2e-spec.ts`, que recorre también la ruta nueva.

## 4. Lectura en PostgreSQL (TDD)

- [x] 4.1 Escribir los tests:
  - `infrastructure/persistence/calendar-date-column.spec.ts`: `toCalendarDate` conserva el día en un proceso hijo con `TZ` `America/Los_Angeles`, `UTC` y `Pacific/Kiritimati` (como `calendar-date.spec.ts`; `tsx` puede cargar el módulo), también el primer y el último día del año.
  - `test/integration/task-repository.int-spec.ts`:
    - Una tarea completa y otra mínima, con todos sus campos; objetivo activo y archivado.
    - Competencias por `position` y no por nombre ni por orden de guardado; con la misma `position`, siempre en el mismo orden.
    - Última actividad y recuento con dos, una y ninguna entrada, la más antigua guardada después, y una entrada con varias tareas.
    - `[]` sin tareas; tareas y entradas de la otra usuaria, con los mismos números y fechas, que no alteran el resultado.
    - Mismo número de consultas, seis como máximo, con una tarea y con varias, todas con objetivo, competencias y entradas, contadas con el evento `query` de un cliente Prisma del test.
    - Los valores del enum `TaskStatus` de Prisma son los de `TASK_STATUSES`.

  Verificación: `make test` y `make test-integration-ci` fallan en los casos nuevos.

- [x] 4.2 Implementar `toCalendarDate` y `PrismaTaskRepository.list` (diseño, decisiones 3 y 4). Actualizar la fila "Lista de tareas" y el párrafo final de `docs/modelo-de-datos.md` §7.3: la última actividad y el recuento se calculan en el adaptador, y el orden, en el dominio. Verificación: `make test`, `make test-integration-ci`, `make lint` y `make format-check` en verde.

## 5. Aislamiento y extremo a extremo

- [x] 5.1 Escribir `test/integration/isolation/tasks.int-spec.ts`:
  - La lista de cada usuaria contiene exactamente los títulos de sus tareas, también con el `id` de la otra en la consulta o en una cabecera, y ningún título, objetivo ni competencia de la otra.
  - Una entrada nueva de `demo2` que menciona su T-001 no cambia la lista de `demo` y sí la de `demo2`.
  - `expectUnchanged` sobre `GET /api/tasks` de la dueña cuando la otra usuaria intenta editar un objetivo vinculado a una de sus tareas, en los dos sentidos y con `expectForeignNotFound: true` (la semilla ya vincula tareas a objetivos en las dos).
  - Por HTTP, los ejemplos de los criterios 2 a 6 en una sola lista, con números que la semilla deja libres si se usa `demo`, conforme a `TaskListSchema`.

  Verificación: `make test-integration-ci` en verde; al quitar temporalmente el filtro `userId` de la consulta de tareas, fallan los tests de aislamiento (restaurarlo después).

- [x] 5.2 Actualizar "Project state" de `CLAUDE.md`: E4-1.2 añade `GET /api/tasks`, `TaskCode`, `TaskStatus` y `toCalendarDate`; las tareas ya tienen API de lectura, pero no interfaz. Verificación: `make format-check` pasa y `CLAUDE.md` no dice que las tareas siguen sin API.

## 6. Comprobación final

- [x] 6.1 Ejecutar `make validate`, `make test`, `make test-integration` (o `make test-integration-ci` sin `.env`) y `openspec validate add-tasks-list-api --strict`. Verificación: todo en verde.

## Workflow follow-up

- Al archivar, añadir un nivel (`../`) a los enlaces relativos a `docs/` de `proposal.md` y `tasks.md`.
