# Tasks

Criterios heredados de [E5-1](../../../../docs/backlog/E5-objetivos/us-crear-y-editar-objetivos.md), en su parte de servidor:

| Criterio o DoD                                           | Tareas        |
| -------------------------------------------------------- | ------------- |
| 5 · Tres contadores (ejemplo 3/1/2)                      | 1.1, 2.1, 3.1 |
| 6 · Sin filtro de periodo (datos)                        | 2.1           |
| 9 · Privacidad de la lista y de los contadores           | 1.1, 2.1, 3.1 |
| `401` sin sesión                                         | 1.1           |
| Heredado de E5-1.2: contadores reales también en `PATCH` | 2.1, 3.1      |
| Heredado de E5-1.2: `expectUnchanged` en el aislamiento  | 3.1           |

Los tests se escriben antes y se ven fallar. Los de integración se ejecutan con `make test-integration-ci`, que no toca la base de desarrollo.

## 1. Contrato, caso de uso y ruta (TDD)

- [x] 1.1 Escribir los tests, ampliando antes el doble `test/support/in-memory-objective-repository.ts` con `list` y con tareas (`userId`, `objectiveId`, `status`, `isAchievement`) de las que deriva los contadores:
  - `objective-contracts.spec.ts`: `ObjectiveListSchema` acepta `items` vacío y con objetivos, y rechaza `items` ausente, un elemento inválido y propiedades de más.
  - `application/objectives/list-objectives.spec.ts`: devuelve solo los objetivos de la usuaria indicada, en el orden del repositorio, y `[]` si no tiene.
  - `test/objectives.e2e-spec.ts`, `GET /api/objectives`: `200` conforme a `ObjectiveListSchema` y sin `X-Client-Date`; activos y archivados, el más antiguo primero; `{"items": []}`; ejemplo del criterio 5 con T-001, T-002 y T-003 preparadas en el test → 3/1/2; sin objetivos de otra usuaria aunque se indique su `id` en la consulta o en una cabecera; `401` sin sesión.

  Verificación: `make test` falla porque faltan el esquema, el caso de uso y la ruta.

- [x] 1.2 Implementar `ObjectiveListSchema` en `packages/shared/src/contracts/objectives.ts`, `list` en el puerto, `ListObjectives`, su proveedor en `ObjectivesModule` y `@Get()` en `ObjectivesController`, y ajustar el comentario del controlador, que dice que todas sus operaciones son escrituras (diseño, decisión 1). `PrismaObjectiveRepository.list` solo se declara, para que compile, y lanza un error hasta la tarea 2.2. Verificación: `make test`, `make lint` y `make typecheck` en verde, con `domain` y `application` sin imports de `@nestjs/*`, `@prisma/client`, `zod` ni `contracts`.

## 2. Contadores reales en PostgreSQL (TDD)

- [x] 2.1 Ampliar `test/integration/objective-repository.int-spec.ts`:
  - `list`: activos y archivados por creación; mismo `created_at` ordenado por `id`; `[]` sin objetivos; sin objetivos de la otra usuaria.
  - Contadores: ejemplo del criterio 5; una tarea sin entradas y otras con una o varias entradas de fechas muy distintas, contadas una vez cada una; varios objetivos, uno sin tareas, y tareas sin objetivo; tareas de la otra usuaria que no alteran el resultado.
  - `update` de un objetivo con tareas devuelve los mismos contadores que `list`.
  - Número de consultas de `list` igual con uno y con varios objetivos, contadas con el evento `query` de un cliente Prisma del test.

  Verificación: `make test-integration-ci` falla en los casos de `list` y en los contadores de `update`.

- [x] 2.2 Implementar `list` con el orden de la decisión 1 y sustituir `countsFor` por el cálculo con `groupBy` filtrado por `userId`, para `list` y `update`; `create` devuelve ceros sin consultar (diseño, decisiones 1 a 3). Eliminar el comentario del hueco aceptado y los `eslint-disable`. Verificación: `make test-integration-ci` y `make lint` en verde.

- [x] 2.3 Fijar con un test de integración que `create` no consulta la tabla `task` y devuelve tres ceros (diseño, decisión 3). Verificación: con la consulta de contadores añadida temporalmente en `create`, el test falla; sin ella, `make test-integration-ci` en verde.

## 3. Aislamiento y extremo a extremo

- [x] 3.1 Ampliar `test/integration/isolation/objectives.int-spec.ts` y quitar su comentario inicial sobre la falta de lectura:
  - Editar un objetivo ajeno, en los dos sentidos, con `expectUnchanged` sobre `GET /api/objectives` de la dueña y `expectForeignNotFound: true`, conservando la comparación de la fila y la de ajeno con inexistente.
  - La lista de cada usuaria contiene exactamente los `id` de sus objetivos, también con el `id` de la otra en la consulta o en una cabecera.
  - Añadir tareas a un objetivo de `demo2` no cambia la lista de `demo` y sí la de `demo2`.
  - Por HTTP, un objetivo con las tres tareas del criterio 5 da 3/1/2 en la lista y en la respuesta de `PATCH`.

  Verificación: `make test-integration-ci` en verde; al quitar temporalmente el filtro `userId` de la consulta de objetivos, fallan los tests de aislamiento de la lista (restaurarlo después).

## 4. Documentación y comprobación final

- [x] 4.1 Actualizar "Project state" de `CLAUDE.md`: E5-1.3 añade `GET /api/objectives` y los contadores reales; quitar que los tres siguen a 0, la mención a `countsFor` y que no hay lista (sigue sin haber interfaz). Verificación: `grep -n "countsFor\|still 0" CLAUDE.md` no devuelve nada y `make format-check` pasa.
- [x] 4.2 Ejecutar `make validate`, `make test` y `make test-integration-ci`, y `openspec validate add-objectives-list-api --strict`. Verificación: todo en verde.

## Workflow follow-up

- Al sincronizar las specs, ampliar el `Purpose` de `openspec/specs/objective-management/spec.md`, que solo menciona el alta y la edición, para que incluya la consulta.
