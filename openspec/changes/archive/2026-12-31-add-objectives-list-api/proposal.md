# Proposal

Ticket [E5-1.3](../../../../docs/backlog/E5-objetivos/us-crear-y-editar-objetivos.md) · criterios 5, 6 (datos) y 9 · RF-29, RF-3.

## Why

La API permite crear y editar objetivos, pero no consultarlos, y los contadores que devuelve son siempre 0 aunque ya hay tareas vinculadas (las siembra E4-1.1). La pestaña Objetivos (E5-1.5) necesita la lista con sus tres contadores reales.

## What Changes

- `GET /api/objectives` devuelve `{ "items": [...] }` con todos los objetivos de la usuaria de la sesión, activos y archivados, del más antiguo al más reciente. Al ser una lectura, no exige `X-Client-Date`.
- Los contadores `tasks`, `completed` y `achievements` se calculan sobre todas las tareas vinculadas, sin filtro de periodo, tanto en la lista como en la respuesta de `PATCH /api/objectives/{id}`. Sustituyen a los ceros provisionales.
- El esquema de la respuesta de la lista se publica en `@diario/shared/contracts`.

El contrato no cambia: `listObjectives` ya está definido en `docs/api/openapi.yaml`.

**Fuera de alcance:** interfaz web (E5-1.4, E5-1.5); archivar, restaurar y eliminar (E5-2); API de tareas (E4-1.2); migraciones y paginación.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `objective-management`: añade la lista de objetivos, exige contadores reales en las respuestas y extiende el aislamiento por usuaria a la lista y a los contadores.

## Impact

- **Código:** `apps/api` (puerto y repositorio de objetivos, caso de uso `ListObjectives`, controlador y módulo) y `packages/shared/src/contracts/objectives.ts`.
- **Base de datos y dependencias:** sin migraciones ni paquetes nuevos.
- **Documentación:** "Project state" de `CLAUDE.md`.
- **Desbloquea:** E5-1.5.
