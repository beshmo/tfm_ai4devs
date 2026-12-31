# Proposal

## Why

La API ya permite crear, editar y listar objetivos con sus contadores (E5-1.2 y E5-1.3), pero la pestaña Objetivos está vacía. Este change (ticket E5-1.5) le da contenido. Es la primera pestaña que usa las piezas comunes de E5-1.4, así que cierra también dos huecos de foco del teclado que quedaron en ellas.

## What Changes

- Pestaña Objetivos: "+ Nuevo objetivo", formulario de alta y de edición en línea (título obligatorio, descripción y "Cómo se mide"), tarjetas con los tres contadores, estado vacío y mensajes de carga y de error.
- Consulta de objetivos en `apps/web/src/api/`, que reutilizará el selector del Diario (E2-1.7).
- La lista se vuelve a pedir después de cada guardado, también si falla (issue #52).
- El foco del teclado no se pierde cuando "Reintentar" desaparece, ni en las pestañas ni en la comprobación inicial de la sesión.
- Al cerrar un mensaje, el foco vuelve al control en el que estaba la usuaria, en lugar de ir a una zona vacía e invisible.

**Fuera de alcance:** archivar, restaurar, eliminar y la sección "Archivados" (E5-2); el selector del Diario y el criterio 3 (E2-1.7); los contadores de la cabecera; tests E2E y 360 px (E1-2); cambios en la API o en los contratos.

## Capabilities

### New Capabilities

- `objectives-tab`: consulta, alta y edición de objetivos desde la interfaz.

### Modified Capabilities

- `web-feedback`: dónde queda el foco al cerrar un mensaje y al terminar un reintento de carga, y que el mensaje no tape el control con el foco.
- `web-access`: dónde queda el foco al reintentar la comprobación inicial de la sesión.

## Impact

- `apps/web/src`: `api/objectives.ts` (nuevo), `features/objectives/`, `shared/feedback`, `shared/states`, `shared/focus` (nuevo), `app/session/AuthGate.tsx`, `app/shell/AppShell.tsx` y `app/app.css`, con sus tests.
- `CLAUDE.md` y `docs/arquitectura.md` §6.
- Sin dependencias nuevas. Sin cambios en `apps/api`, `packages/shared` ni el contrato HTTP.
