# Proposal

Ticket [E4-1.2](../../../../docs/backlog/E4-seguimiento-de-tareas/us-lista-de-tareas.md) · criterios 1 a 6 (datos) y 9 · RF-15 (formato del ID), RF-20, RF-3.

## Why

Las tareas y entradas ya se guardan (E4-1.1), pero la API no permite consultarlas. La pestaña Tareas (E4-1.3) y el selector de tarea del Diario (E2-1.6) necesitan la lista, con la última actividad y el número de entradas de cada tarea.

## What Changes

- `GET /api/tasks` devuelve `{ "items": [...] }` con todas las tareas de la usuaria de la sesión y todos los campos del esquema `Task`. Al ser una lectura, no exige `X-Client-Date`.
- La última actividad y el número de entradas se calculan a partir de las entradas que mencionan la tarea.
- El orden es el de RF-20: última actividad descendente, a igual fecha por ID ascendente, y al final las tareas sin entradas, por ID ascendente.
- La API forma el ID `T-003` a partir del número de la tarea.
- `@diario/shared` publica `TaskStatus` en `kernel` y los esquemas de la lista en `contracts`.

El contrato no cambia: `listTasks` ya está definido en `docs/api/openapi.yaml`.

**Fuera de alcance:** búsqueda y filtros (S2, E4-5); interfaz (E4-1.3); línea de tiempo (E4-2); edición (E4-3), y con ella el criterio 7; la secuencia de ID (E2-1.1); la entidad `Task` y su invariante de escritura (E2-1.2); paginación; migraciones.

## Capabilities

### New Capabilities

- `task-management`: consulta de las tareas de la usuaria a través de la API, con su ID, su actividad y su orden. Las historias de E4 que editan, eliminan o despliegan tareas la ampliarán.

### Modified Capabilities

Ninguna. `diary-persistence` define lo que garantiza la base, y no cambia.

## Impact

- **Código:** `packages/shared/src` (`kernel` y `contracts`) y `apps/api` (dominio, caso de uso `ListTasks`, repositorio de tareas de solo lectura, controlador y módulo).
- **Base de datos y dependencias:** sin migraciones ni paquetes nuevos.
- **Documentación:** `CLAUDE.md`, `docs/arquitectura.md` §7 y `docs/modelo-de-datos.md` §7.3.
- **Desbloquea:** E4-1.3 y E2-1.6.
