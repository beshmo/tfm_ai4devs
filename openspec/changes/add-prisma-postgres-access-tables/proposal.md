# Proposal

## Why

La API (E1-1.1) ya compila y se prueba, pero no tiene persistencia: no hay Prisma, ni PostgreSQL local, ni tablas. El login (E1-1.4), el _seed_ (E1-1.3) y la sesión obligatoria (E1-1.5) necesitan `app_user` y `session`, y los tests de integración contra PostgreSQL real que fija la arquitectura (§4) todavía no tienen base. El change `add-container-images-compose-ci` también espera el servicio `postgres`, `.env.example` y `prisma/schema.prisma` para ampliar su Dockerfile y su compose. El ticket E1-1.2 del backlog los entrega.

## What Changes

- Prisma en `apps/api` (cliente y CLI), con `prisma/schema.prisma` que declara solo `AppUser` (`app_user`) y `Session` (`session`) según `docs/modelo-de-datos.md` §3.2, §3.10 y §4. El resto de modelos llega con las historias que los usan (E5-1.1, E4-1.1, E2-1.1).
- Primera migración `add_auth` con `app_user` (`username` único) y `session` (forma exacta de `connect-pg-simple`, índice `IDX_session_expire`), creada por Prisma y no por la librería (DM-8). `gen_random_uuid()` como valor por defecto de `id` en la propia migración, como dice el modelo.
- Servicio `postgres` en `deploy/compose/docker-compose.yml` con volumen `pgdata` y _healthcheck_. Los servicios `api` y `web` los añade E1-1.6.
- `.env.example` en la raíz con las variables vacías (RNF-7, RNF-12) y `.gitignore` para `.env`.
- Base de tests de integración en `apps/api`: tercer proyecto de Jest (`integration`, `*.int-spec.ts`) contra PostgreSQL real, con una base aislada por ejecución, migraciones aplicadas con `prisma migrate deploy` y limpieza entre tests. Primer test: `username` repetido se rechaza (escrito antes de la migración).
- Comprobación de que `schema.prisma` no presenta deriva respecto a la base migrada (`prisma migrate diff --exit-code`).
- Scripts `db:generate`, `db:migrate:dev`, `db:migrate:deploy` y `test:integration`; actualización de `CLAUDE.md` con los comandos nuevos.

Fuera de alcance: _seed_ y hash Argon2id (E1-1.3), `express-session` y `connect-pg-simple` (E1-1.4), el resto de tablas, los servicios `api`/`web` de compose y el paso de `prisma generate` en el Dockerfile (tarea 4.1 de `add-container-images-compose-ci`), y los repositorios Prisma del dominio.

## Capabilities

### New Capabilities

- `access-persistence`: esquema de base de datos de acceso (`app_user`, `session`), su ciclo de migraciones sin deriva y el entorno local de PostgreSQL con configuración sin secretos en el repositorio.

### Modified Capabilities

<!-- Ninguna: los requisitos de api-skeleton y monorepo-structure no cambian. -->

## Impact

- Código nuevo: `apps/api/prisma/**` (esquema y migración), `apps/api/test/integration/**` (arnés y primer test), `apps/api/jest.config.js` (proyecto `integration`), `deploy/compose/docker-compose.yml`, `.env.example`, `.gitignore`.
- Dependencias de `apps/api`: `@prisma/client` (producción) y `prisma` (desarrollo); `pnpm-lock.yaml`.
- `pre-commit` ejecuta `pnpm test`: el proyecto `integration` necesita PostgreSQL, así que `pnpm test` debe seguir pasando sin base de datos (ver `design.md`).
- Desbloquea E1-1.3 y la parte de Prisma y compose de `add-container-images-compose-ci`.
