# Proposal

## Why

La base guarda usuarias, sesiones y objetivos, pero no hay dónde guardar tareas, competencias ni entradas. De esas tablas dependen la lista de tareas (E4-1.2, RF-20), los contadores de objetivos (E5-1.3), la secuencia de ID (E2-1.1) y todo el registro diario. El ticket E4-1.1 las entrega con su migración propia y con unos datos ficticios mínimos en el _seed_.

## What Changes

- Tipo `task_status` y tablas `task`, `skill`, `task_skill`, `entry` y `entry_item`, tal como las fija `docs/modelo-de-datos.md` (§3.1, §3.5–§3.9, §4 y §8), en la migración `add_tasks_skills_entries`.
- Foráneas compuestas `(x_id, user_id)`: la base rechaza cualquier enlace entre registros de dos usuarias, incluida una tarea vinculada a un objetivo ajeno (RF-3, ADR-0004). La de tarea a objetivo es además `ON UPDATE NO ACTION`: cambiar la dueña de un objetivo con tareas se rechaza en lugar de traspasarlas.
- Siete restricciones `CHECK` escritas a mano (§5): fecha de finalización si y solo si `COMPLETED`, número positivo, título y nombre no vacíos, clave de competencia normalizada y posiciones no negativas.
- El _seed_ añade para `demo` cinco tareas en los tres estados (una es un logro y otra no tiene entradas), tres competencias y cuatro entradas; para `demo2`, una tarea y una entrada. Nunca modifica lo que ya exista ni devuelve un elemento o una competencia que la usuaria haya quitado.
- Tests de integración contra PostgreSQL real, escritos antes, con uno por restricción; ajuste de los tres tests del _seed_ que las nuevas foráneas rompen.

Fuera de alcance: `task_code_sequence` y su `CHECK` (E2-1.1); API, repositorios, dominio, contratos e interfaz (E4-1.2 en adelante); datos semilla del informe (historias de E6).

## Capabilities

### New Capabilities

- `diary-persistence`: almacenamiento de tareas, competencias, entradas y elementos de cada usuaria, con las garantías que da la base sea cual sea el código que escriba en ella.

### Modified Capabilities

- `seed-data`: el _seed_ añade tareas, competencias y entradas ficticias sin pisar el trabajo de las usuarias. Cambian dos escenarios: la recuperación vacía también las tablas nuevas, y borrar un objetivo sembrado exige que no tenga tareas vinculadas.

## Impact

- Código: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<marca>_add_tasks_skills_entries/`, `apps/api/prisma/seed.ts` y tests en `apps/api/test/integration/`. En `apps/api/src/` solo cambia un comentario (`countsFor` en `prisma-objective.repository.ts`, que afirmaba que no hay tabla `task`); nada en `apps/web` ni `packages/shared`.
- Despliegue: `migrate-seed` aplica la migración y siembra los datos, sin cambios en compose ni en la imagen. La migración solo añade un tipo y cinco tablas.
- Dependencias: ninguna nueva (`pg` ya lo es de `@diario/api`).
- Documentación: `CLAUDE.md`, `docs/modelo-de-datos.md` (§3.5, §4 y §9), `README.md` (Ticket 1) y una nota en el ticket E2-1.2 del backlog.
- Seguridad (OWASP): A01 (aislamiento garantizado por foráneas compuestas), A03 (SQL estático o parametrizado), A04 (longitudes e invariantes en la base) y A09 (el _seed_ no imprime contenido). Análisis completo en `design.md`.
