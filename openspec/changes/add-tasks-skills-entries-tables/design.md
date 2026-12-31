# Design

## Context

Motivación y alcance: `proposal.md`; requisitos: `specs/`. La forma de las tablas está aprobada (`docs/modelo-de-datos.md` §3–§5 y §8; DM-1, DM-3, DM-5, DM-6, DM-7; ADR-0004) y este change no la rediseña.

Estado actual que condiciona el cambio:

- Prisma 6.19 y `postgres:17-alpine`. Hay dos migraciones: `add_auth` y `add_objectives`.
- `prisma/seed.ts` se ejecuta en cada despliegue (`migrate-seed`) dentro de la imagen `api`, que no lleva `src/`. De la firma de `runSeed` y de `SeedResult` dependen cinco ficheros de test y `isolation.ts`.
- `resetDatabase()` enumera las tablas de `public` y las trunca con `CASCADE`: cubre las nuevas sin cambios.

**Qué está comprobado.** La propuesta se redactó sin Docker; la implementación lo ha verificado contra `postgres:17-alpine`.

- El esquema de §4, sin `TaskCodeSequence`, es válido en la versión de Prisma del repositorio, y la migración generada solo crea lo nuevo, con los nombres de restricción de la decisión 3.
- Los códigos de error y nombres de restricción de la decisión 3 se han observado tal como figuran en la tabla.
- Los tres tests del _seed_ de "Efecto en los tests existentes", en su versión anterior, fallan con el _seed_ nuevo: dos con `23503` (`task_objective_id_user_id_fkey`) y el de cambio de dueña con `23505` (número 1 de `demo2` ya usado), esto último antes de la decisión 11: ahora la base rechaza el propio cambio de dueña con `23503`.

## Goals / Non-Goals

**Goals:**

- Que la base sostenga por sí sola las reglas de las cinco tablas, con un test por restricción.
- Un _seed_ que nunca pise el trabajo de las usuarias ni falle por él.

**Non-Goals:**

- Validar datos para la API o la interfaz, calcular `name_key` (DM-3: lo hará el dominio) o convertir fechas en adaptadores.
- Sembrar los ejemplos de aceptación del PRD que cita §9: llegan con las historias de E6.

## Decisions

1. **Modelos de Prisma literales de §4, sin `TaskCodeSequence`.** Se añaden también los lados inversos en `AppUser` y `Objective`, que no cambian sus tablas. `task_code_sequence` llega en E2-1.1.
2. **Los siete `CHECK` se añaden a mano al final de la migración**, generada con `--create-only`, con los nombres y expresiones de §5. Prisma no los compara: el test de deriva **no avisaría si faltara uno**. Los protege un test por restricción que comprueba su nombre.
3. **Los tests de restricciones usan `pg` y consultas parametrizadas**, no Prisma. El error de `pg` expone `code` y `constraint` como campos; los de `$executeRaw` solo llegan dentro de un texto que no garantiza el nombre en una violación de unicidad. `pg` ya es dependencia y `database.ts` ya lo usa. Los `INSERT` indican siempre `updated_at` en `task` y `entry`, que no tiene valor por defecto. Cada rechazo se acompaña de una fila válida casi idéntica que se acepta.

   | Caso                                                                 | Código  | Restricción                                                                     |
   | -------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------- |
   | Número repetido                                                      | `23505` | `task_user_id_number_key`                                                       |
   | Número 0                                                             | `23514` | `task_number_positive`                                                          |
   | Título de tarea en blanco                                            | `23514` | `task_title_not_blank`                                                          |
   | Estado y fecha de finalización incoherentes                          | `23514` | `task_completed_on_iff_completed`                                               |
   | Objetivo inexistente o ajeno; borrarlo o cambiar su dueña con tareas | `23503` | `task_objective_id_user_id_fkey`                                                |
   | Clave de competencia repetida                                        | `23505` | `skill_user_id_name_key_key`                                                    |
   | Nombre de competencia en blanco                                      | `23514` | `skill_name_not_blank`                                                          |
   | Clave vacía o con espacios en los extremos                           | `23514` | `skill_name_key_normalized`                                                     |
   | Par tarea–competencia repetido                                       | `23505` | `task_skill_pkey`                                                               |
   | Posición negativa                                                    | `23514` | `task_skill_position_non_negative`, `entry_item_position_non_negative`          |
   | Competencia ajena a la usuaria del vínculo; borrar una en uso        | `23503` | `task_skill_skill_id_user_id_fkey`                                              |
   | Tarea ajena a la usuaria del vínculo                                 | `23503` | `task_skill_task_id_user_id_fkey`                                               |
   | Fecha de entrada repetida                                            | `23505` | `entry_user_id_entry_date_key`                                                  |
   | Tarea repetida en una entrada                                        | `23505` | `entry_item_entry_id_task_id_key`                                               |
   | Tarea ajena a la usuaria del elemento; borrar una mencionada         | `23503` | `entry_item_task_id_user_id_fkey`                                               |
   | Entrada ajena a la usuaria del elemento                              | `23503` | `entry_item_entry_id_user_id_fkey`                                              |
   | Usuaria inexistente; borrar una con tareas, competencias o entradas  | `23503` | `task_user_id_fkey`, `skill_user_id_fkey`, `entry_user_id_fkey`                 |
   | Columna obligatoria a `NULL`; longitud excedida; estado desconocido  | —       | Sin nombre de restricción: `23502` (se comprueba la columna), `22001` y `22P02` |

4. **El _seed_ busca por clave natural y crea lo que falte, con `update` vacío.** Las tareas se buscan por `(user_id, number)`, las competencias por `(user_id, name_key)` y las entradas por `(user_id, entry_date)`; el `id` fijo solo se usa al crear. Buscar por `id`, como en los objetivos, fallaría con `P2002` si otra fila ocupara la clave natural. La fila devuelta, sea la nueva o la existente, da el `id` real para sus hijos. `user_id` es siempre el de la fila real de la usuaria, como ya hace `seedObjectives`.
5. **Los hijos nacen solo con su padre, en una transacción.** Para cada tarea o entrada sembrada: si existe, se devuelve su `id` y no se toca nada más; si falta, se crea junto con sus vínculos o elementos en una `$transaction`.
   - Lo que la usuaria haya quitado no vuelve: quitar un elemento o una competencia es editar una fila que sigue existiendo. Reponer un elemento, además, dejaría el estado de la tarea en desacuerdo con su última mención (RF-14).
   - `UNIQUE (entry_id, task_id)` no puede chocar: los elementos solo se insertan en una entrada recién creada, y sus tareas tienen números distintos, luego filas distintas. Lo mismo vale para la clave primaria de `task_skill`.
   - Sin transacción, un fallo entre el padre y los hijos dejaría para siempre una entrada sin elementos, porque la siguiente ejecución ya la daría por existente.
   - Las competencias se crean dentro de la transacción de la tarea que las usa. Sembrarlas aparte devolvería, ya huérfana, la que DM-4 manda borrar al dejar de usarse.

   Alternativa: `upsert` de cada hijo por su `id`; se descarta porque revierte lo quitado en cada despliegue.

6. **Una tarea o entrada borrada entera sí reaparece**, igual que un objetivo: el _seed_ no distingue un borrado voluntario de un volumen perdido, y recuperar lo segundo es su función.
7. **Objetivo de otra dueña.** `seedObjectives` devuelve, por `id`, la dueña real de cada objetivo. Si no coincide con la de la tarea, esta se crea sin objetivo; vincularla violaría la foránea compuesta y detendría el despliegue. La spec vigente ya admite ese estado.
8. **`runSeed`, `SeedResult` y la salida por consola no cambian.** El orden es usuarias, objetivos, tareas (con sus competencias) y entradas. La validación de contraseñas sigue siendo lo primero.
9. **Datos sembrados.** Constantes exportadas (`SEED_SKILLS`, `SEED_TASKS`, `SEED_ENTRIES`), para que los tests no repitan los UUID. Textos en español, por ser contenido de producto. Las fechas son fijas y pasadas. `name_key` va escrita en la constante: el _seed_ no puede importar el normalizador del dominio.

   Competencias (todas de `demo`):

   | `id`                                   | `name`         | `name_key`       |
   | -------------------------------------- | -------------- | ---------------- |
   | `da916a02-a393-46c5-bd7c-b525b13f8dbc` | Automatización | `automatización` |
   | `384491af-940c-4ba5-839b-b3bc91c2050b` | PostgreSQL     | `postgresql`     |
   | `58946463-db9a-4c6e-9499-b8abf66483ff` | Documentación  | `documentación`  |

   Tareas. "Tiempo de respuesta" es el objetivo `6b975d6e-…`, "Compartir conocimiento" es `6ab5d371-…` y "Documentación interna" es `5aefe958-…`:

   | Usuaria | N.º | `id`                                   | Título                                      | Estado (finalización)       | Objetivo               | Competencias, por posición |
   | ------- | --- | -------------------------------------- | ------------------------------------------- | --------------------------- | ---------------------- | -------------------------- |
   | `demo`  | 1   | `a2e83887-192f-42ae-aba3-93b0943876ec` | Automatizar la comprobación de las copias   | `COMPLETED` (2026-02-10)    | Tiempo de respuesta    | Automatización, PostgreSQL |
   | `demo`  | 2   | `1d4f4ee7-d5cb-42e5-9c78-d82605ab8696` | Preparar una guía de incidencias frecuentes | `IN_PROGRESS`               | Compartir conocimiento | Documentación              |
   | `demo`  | 3   | `25b4c8bf-11c1-4bbb-b5b7-8cb57c05977a` | Revisar los avisos de monitorización        | `PAUSED`                    | Tiempo de respuesta    | Automatización             |
   | `demo`  | 4   | `2d0d06fa-7cd9-4a93-9b1e-34884294ed9d` | Ordenar las plantillas del equipo           | `COMPLETED` (2026-02-05)    | —                      | —                          |
   | `demo`  | 5   | `3658e620-fcef-4ab1-a457-860af2041ee5` | Explorar un tablero de métricas             | `IN_PROGRESS`, sin entradas | —                      | —                          |
   | `demo2` | 1   | `5e2e6171-0dcf-4541-8ac9-a6ef9656ff3f` | Actualizar el índice de la documentación    | `IN_PROGRESS`               | Documentación interna  | —                          |

   Solo la tarea 1 de `demo` es un logro y tiene resultado ("Las copias se comprueban solas cada noche y los fallos se detectan el mismo día") y evidencias (`https://example.com/informe-copias`, dominio reservado para ejemplos).

   Entradas y elementos, por posición. "Marcas" son los `changed_*` a `true`, según la regla de §3.9 (en una tarea nueva se compara con valores vacíos):

   | Usuaria | Fecha      | `id` de la entrada                     | Tarea | `id` del elemento                      | Estado        | Nota                                         | Marcas                       |
   | ------- | ---------- | -------------------------------------- | ----- | -------------------------------------- | ------------- | -------------------------------------------- | ---------------------------- |
   | `demo`  | 2026-02-03 | `81cb2c48-04e5-44aa-9303-17e847b3f636` | 1     | `01b253b0-4f0c-45f6-a126-ceef67bc28f7` | `IN_PROGRESS` | Primera versión del script de comprobación   | objetivo, competencias       |
   | `demo`  | 2026-02-03 | (la misma)                             | 2     | `378e6621-88ff-45e6-bf69-208a0966053b` | `IN_PROGRESS` | Lista de las incidencias más repetidas       | objetivo, competencias       |
   | `demo`  | 2026-02-05 | `d7488894-753f-453a-8ded-12fe9bb34b28` | 3     | `d7c8f3d7-dea4-408f-b255-a2b391ffbb2c` | `IN_PROGRESS` | Repaso de los avisos que nadie atiende       | objetivo, competencias       |
   | `demo`  | 2026-02-05 | (la misma)                             | 4     | `7af84568-9095-47da-9d5f-83304f915ddb` | `COMPLETED`   | (vacía)                                      | —                            |
   | `demo`  | 2026-02-10 | `2e12d27c-5716-4cfa-8e93-475baee1cf70` | 1     | `04dd8ac4-ba36-4fa4-9810-5f90caf0e129` | `COMPLETED`   | Comprobación en marcha y documentada         | resultado, evidencias, logro |
   | `demo`  | 2026-02-10 | (la misma)                             | 2     | `d942246e-feec-4325-9fa6-45df64a98bc2` | `IN_PROGRESS` | Redactados los tres primeros casos           | —                            |
   | `demo`  | 2026-02-12 | `56302cdc-1874-4f71-8f09-f8a7e627dc14` | 3     | `c3de22ee-88e0-4459-94fd-035429c73053` | `PAUSED`      | A la espera de decidir qué avisos se retiran | —                            |
   | `demo2` | 2026-02-03 | `94896770-824e-4300-9226-e88507ce61a2` | 1     | `ca8d2a28-6083-4953-a194-05a4b7a8f738` | `IN_PROGRESS` | Revisados los primeros apartados             | objetivo                     |

   Coherencia: el último elemento de las tareas 1, 2, 3 y 4 de `demo` da `COMPLETED` (02-10), `IN_PROGRESS` (02-10), `PAUSED` (02-12) y `COMPLETED` (02-05), igual que su fila. Los datos cubren los criterios 2 y 6 de E4-1 (tareas con dos menciones), el 4 (empate entre la 1 y la 2) y el 5 (la 5, sin entradas). `demo2` repite a propósito un número y una fecha de `demo`, para el criterio 9.

10. **Numeración y E2-1.1.** Los números van seguidos desde 1. E2-1.1 fijará `last_number` con `GREATEST(last_number, max(number))` (§9): 5 para `demo` y 1 para `demo2`. Sus tests, que hablan de T-001 a T-004, preparan sus propias tareas.

11. **La foránea de tarea a objetivo es `ON UPDATE NO ACTION`** (decisión de la propietaria, tras la revisión). Prisma pone `CASCADE` por defecto y el modelo aprobado no decía nada de `ON UPDATE`: cambiar la dueña de un objetivo traspasaba en silencio a la otra usuaria las tareas vinculadas que no tuvieran competencias, entradas ni el número repetido. Ahora la base lo rechaza. Solo cambia esta foránea; las demás y el ADR-0004 siguen igual.

### Efecto en los tests existentes

Revisados todos los usos de `resetDatabase` y `runSeed`, y los borrados y cambios de dueña de `app_user` y `objective`:

| Fichero (`apps/api/test/integration/`)                                                                                                               | Efecto                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `seed`, "recovers the users after the table is emptied"                                                                                              | **Se rompe**: `DELETE FROM objective` choca con las tareas vinculadas. Debe vaciar antes `entry`, `task` y `skill`           |
| `seed`, "recreates a deleted objective…"                                                                                                             | **Se rompe** por lo mismo. Debe desvincular antes las tareas; tras el _seed_ siguen desvinculadas                            |
| `seed`, "does not reassign a seeded objective…"                                                                                                      | **Se rompe**: la base rechaza cambiar la dueña de un objetivo con tareas vinculadas (decisión 11). Debe desvincularlas antes |
| `seed`, resto                                                                                                                                        | Sin cambios: comparan solo usuarias u objetivos                                                                              |
| `migrations`                                                                                                                                         | No se rompe (`arrayContaining`); se amplía con las cinco tablas                                                              |
| `seed-main`                                                                                                                                          | No se rompe; se amplía con las tareas y las entradas                                                                         |
| `objective-table`                                                                                                                                    | Sin cambios: su borrado de usuaria parte de una con un solo objetivo y ninguna tarea                                         |
| `isolation/objectives`, `isolation/identity`, `isolation.ts`                                                                                         | Sin cambios: solo cuentan y editan objetivos, sin borrar ni cambiar de dueña                                                 |
| `app-user`, `auth-session`, `error-log`, `objective-repository`, `password-hasher`, `session-expiry`, `session-table`, `user-repository`, `database` | Sin cambios: limpian con `resetDatabase()` y ninguno borra usuarias ni objetivos                                             |

### OWASP Top 10 (ADR-0002)

| Categoría | Aplicación en este change                                                                                                                                                                                       |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01       | `user_id` obligatorio en las cinco tablas y foráneas compuestas: ningún camino enlaza registros de dos usuarias. No hay endpoints; el filtrado, los `401` y los tests de aislamiento por HTTP llegan con E4-1.2 |
| A02       | Sin cambios en contraseñas; ninguna en código, tests ni documentación                                                                                                                                           |
| A03       | El SQL de la migración es estático; el _seed_ usa el cliente de Prisma, y los tests, parámetros `$n`, nunca valores concatenados                                                                                |
| A04       | Longitudes de DM-7 e invariantes de estado, número y posición en la base. `note` es `text` sin límite por decisión aprobada (§3.9): el límite de 4000 lo pondrá la API                                          |
| A05       | Sin configuración nueva                                                                                                                                                                                         |
| A06, A08  | Sin dependencias nuevas; migración versionada, que no se edita después de integrarla                                                                                                                            |
| A07       | No aplica: no cambia el acceso                                                                                                                                                                                  |
| A09       | Los errores de PostgreSQL pueden incluir la fila rechazada. El _seed_ sigue imprimiendo solo el nombre del error, sin contenido del diario                                                                      |
| A10       | No aplica: las evidencias son texto y el servidor no las visita                                                                                                                                                 |

## Risks / Trade-offs

- [Una entrada sembrada que la usuaria elimine reaparece en el siguiente despliegue, y el estado actual de su tarea puede no coincidir con el del elemento que vuelve] → consecuencia aceptada de la decisión 6: el _seed_ no toca la tarea. Se documenta en `CLAUDE.md` y en §9; conviene recordarlo en la historia que permita eliminar entradas.
- [Si `demo` ya usaba un número sembrado para una tarea propia, las entradas sembradas la mencionan y cambian su última actividad y su número de entradas] → la fila de la tarea no cambia; solo ocurre si la tarea es anterior a la primera siembra de esa entrada, algo imposible hoy porque no hay forma de crear tareas.
- [Si una fila ajena ocupa un `id` sembrado y la clave natural está libre, la creación falla con `P2002`] → solo se llega ahí cambiando a mano la dueña, el número o la fecha con SQL; se prefiere un fallo visible a un dato mal atribuido.
- [Dos _seeds_ simultáneos, o un _seed_ mientras la usuaria crea la misma clave, pueden acabar con `P2002`] → la transacción se deshace sin daños y repetir el _seed_ lo resuelve; el despliegue lanza un solo `migrate-seed`.
- [Cambiar los textos del _seed_ no actualiza las bases ya sembradas] → aceptado, como en los objetivos.
- [`skill.name_key` es `varchar(60)`, como `name`, pero al pasar a minúsculas algunos nombres crecen: "İ" seguida de 59 letras cabe en `name` y da una clave de 61, que PostgreSQL rechaza] → límite conocido; la columna se mantiene y `SkillNormalizer` (E2-1.2) valida también la longitud de la clave para devolver un error de validación.
- [Hasta E5-1.3, `PATCH /api/objectives/{id}` devuelve los contadores a cero aunque el _seed_ ya vincule tareas] → ya aceptado en el diseño de E5-1.2 y asignado a E5-1.3; este change solo corrige el comentario de `countsFor`.
- [`btrim` solo quita espacios: un título de tabuladores pasa el `CHECK`] → límite conocido de §5; la regla completa irá en el dominio.
- [PostgreSQL 18 cambia el código de un borrado impedido por `RESTRICT` a `23001`] → el compose fija la 17; al subir de versión habrá que ajustar esos tests.

## Migration Plan

1. `prisma migrate deploy` crea el tipo y las tablas, y el _seed_ añade los datos; en compose y Kubernetes lo hace `migrate-seed`. No hay datos previos que convertir.
2. Retroceso: la versión anterior de la API y de su _seed_ funciona con las tablas presentes, así que basta con desplegarla. Retirar las tablas exige una migración nueva y pierde sus datos.
3. Si la migración falla, PostgreSQL la deshace, pero Prisma bloquea las siguientes con `P3009`: hay que corregir la causa, ejecutar `prisma migrate resolve --rolled-back <marca>_add_tasks_skills_entries` y repetir `migrate deploy`.
