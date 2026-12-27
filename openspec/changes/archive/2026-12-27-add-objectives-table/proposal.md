# Proposal

## Why

La base solo tiene las tablas de acceso (`app_user` y `session`): no hay dónde guardar los objetivos del periodo (RF-27), y de esa tabla dependen el alta y la edición en la API (E5-1.2) y la foránea compuesta de `task` (E4-1.1, ADR-0004). El ticket E5-1.1 del backlog la entrega con su migración propia y con unos objetivos ficticios en el _seed_.

## What Changes

- Tabla `objective`, tal como la fija `docs/modelo-de-datos.md` §3.4 y §4: pertenece a una usuaria (foránea `RESTRICT` a `app_user`), con título obligatorio, descripción, "Cómo se mide", marca de archivado y marcas técnicas.
- La base rechaza un título ausente, vacío o de solo espacios, como red de seguridad del criterio 2 de E5-1.
- `UNIQUE (id, user_id)`, destino de la foránea compuesta que añadirá `task`, e índice por `user_id`.
- Migración versionada propia `add_objectives`.
- El _seed_ añade tres objetivos ficticios: dos para `demo` (uno completo y otro solo con título) y uno para `demo2`. Solo crea los que faltan: nunca revierte lo que una usuaria haya editado.
- Tests de integración contra PostgreSQL real, escritos antes; ajuste de los tests del _seed_ que vacían `app_user`, porque la nueva foránea lo impide si quedan objetivos.

Fuera de alcance: la tabla `task` y cualquier relación con ella (E4-1.1); entidad de dominio, repositorios, casos de uso, endpoints y contratos (E5-1.2 en adelante); interfaz (E5-1.4 y E5-1.5); archivar, restaurar y eliminar (E5-2).

## Capabilities

### New Capabilities

- `objective-persistence`: almacenamiento de los objetivos de cada usuaria, con las restricciones que la base garantiza sea cual sea el código que escriba en ella.

### Modified Capabilities

- `seed-data`: el _seed_ añade objetivos ficticios para las dos usuarias sin sobrescribir ediciones; el escenario de recuperación de "Seed is idempotent" pasa a vaciar también los objetivos, porque ya no se puede vaciar `app_user` a solas.

## Impact

- Código: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<marca>_add_objectives/`, `apps/api/prisma/seed.ts` y tests en `apps/api/test/integration/`. Nada en `apps/api/src/`, `apps/web` ni `packages/shared`.
- Configuración de tests: `apps/api/package.json` y `apps/api/jest.config.js`, para que el límite de 30 s de los tests de integración se aplique de verdad.
- Despliegue: `migrate-seed` aplica la migración y siembra los objetivos en el siguiente arranque, sin cambios en compose ni en la imagen. La migración solo añade una tabla.
- Dependencias: ninguna nueva.
- Documentación: `CLAUDE.md` y `docs/modelo-de-datos.md` §9.
- Seguridad (OWASP): A01 (cada objetivo tiene dueña, obligatoria y existente), A03 (sin SQL concatenado), A04 (longitudes acotadas y título no vacío), A09 (el _seed_ no imprime contenido). Análisis completo en `design.md`.
