# Tasks

## 1. Entorno local y configuración

- [x] 1.1 Crear la rama `feature/prisma-postgres-access-tables` desde `main` y verificar con `git branch --show-current`.
- [x] 1.2 Crear `.env.example` en la raíz con `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` y `DATABASE_URL` vacías, y añadir `.env` a `.gitignore`. Verificación: `grep -E '=.+' .env.example` no devuelve nada; `touch .env && git status --short` no lo lista.
- [x] 1.3 Crear `deploy/compose/docker-compose.yml` con el servicio `postgres` (`postgres:17-alpine`, volumen `pgdata`, `healthcheck` con `pg_isready`, puerto publicado solo en `127.0.0.1`, variables obligatorias con `${VAR:?}`). Verificación: `docker compose --env-file .env -f deploy/compose/docker-compose.yml config` sin `.env` falla nombrando la variable que falta, y con un `.env` local de prueba, `up -d postgres` llega a `healthy` y un reinicio conserva los datos.
- [x] 1.4 Añadir `@prisma/client` y `prisma` (`^6`) y `pg` con `@types/pg` (dev) a `apps/api`, el script `postinstall` con `prisma generate` y los scripts `db:generate`, `db:migrate:dev`, `db:migrate:deploy` y `test:integration`; aprobar los _build scripts_ de Prisma en `pnpm-workspace.yaml`. Verificación: `pnpm install --frozen-lockfile` termina sin errores y `pnpm --filter @diario/api exec prisma --version` imprime la versión 6.

## 2. Arnés de integración y test de unicidad (TDD)

- [x] 2.1 Añadir el proyecto `integration` a `apps/api/jest.config.js` (`test/**/*.int-spec.ts`, un solo _worker_, `globalSetup` y `globalTeardown`) y cambiar el script `test` para ejecutar solo `unit` y `contract`. Verificación: `pnpm test` pasa sin base de datos y `pnpm --filter @diario/api test:integration` sin tests aún termina indicando que no hay ninguno.
- [x] 2.2 Escribir el arnés en `apps/api/test/integration/`: `globalSetup` (crea `diario_test_<id>`, ejecuta `prisma migrate deploy` contra ella y exporta `TEST_DATABASE_URL`), `globalTeardown` (`DROP DATABASE … WITH (FORCE)`), helpers `createTempDatabase()` y `resetDatabase()` (trunca las tablas de `public` salvo `_prisma_migrations` y se niega a actuar si la base no empieza por `diario_test_`). Sin `DATABASE_URL`, falla con mensaje claro. Verificación: test del propio arnés que comprueba el error sin `DATABASE_URL` y la negativa a truncar una base con otro nombre.
- [x] 2.3 Crear `prisma/schema.prisma` mínimo (generador `prisma-client-js`, `datasource` PostgreSQL) y escribir `test/integration/app-user.int-spec.ts` con los escenarios de la spec (username duplicado rechazado, `id` y `created_at` generados, sin `password_hash` rechazado) usando `resetDatabase()` en `beforeEach`. Verificación: `pnpm --filter @diario/api test:integration` falla porque `app_user` no existe (evidencia guardada en la descripción del commit/PR).

## 3. Esquema y migración `add_auth`

- [x] 3.1 Añadir `AppUser` y `Session` a `schema.prisma` según `docs/modelo-de-datos.md` §4, con `id` como `@default(dbgenerated("gen_random_uuid()"))`, y generar la migración con `prisma migrate dev --create-only --name add_auth`; revisar el SQL (uuid por defecto en la base, unicidad de `username`, `IDX_session_expire`). Verificación: existe `prisma/migrations/<marca>_add_auth/migration.sql` con `gen_random_uuid()` y los tres elementos revisados.
- [x] 3.2 Escribir `test/integration/session-table.int-spec.ts` (ida y vuelta de una fila, `sid` duplicado rechazado, existencia de `IDX_session_expire`) y `test/integration/migrations.int-spec.ts` (`migrate deploy` repetido sin error, y `migrate diff --exit-code` contra una base _shadow_ vacía distinta sin deriva). Verificación: se ven fallar antes de 3.1 y pasan después; `pnpm --filter @diario/api test:integration` en verde.
- [x] 3.3 Aplicar la migración sobre la base de desarrollo del compose con `pnpm --filter @diario/api db:migrate:deploy`. Verificación: `psql … -c '\dt'` lista `app_user`, `session` y `_prisma_migrations`.

## 4. Documentación

- [x] 4.1 Actualizar `docs/modelo-de-datos.md` §3.2/§4 con `gen_random_uuid()` como valor por defecto en la base de `app_user.id` (decisión 4 del diseño) y coherencia con el resto de modelos que usan `@default(uuid())`. Verificación: `pnpm prettier --check .` pasa y el documento no queda con dos criterios distintos para el mismo campo; si el resto de modelos debe cambiar igual, anotarlo en la sección de decisiones.
- [x] 4.2 Actualizar `CLAUDE.md` (estado del proyecto y comandos: levantar `postgres`, `db:*`, `test:integration`, y que `pnpm test` no incluye integración). Verificación: los comandos documentados se ejecutan tal cual y `pnpm prettier --check .` pasa.

## 5. Comprobación final

- [x] 5.1 Con `postgres` levantado: `pnpm test`, `pnpm --filter @diario/api test:integration`, `pnpm eslint .`, `pnpm prettier --check .` y `pnpm --filter @diario/api build` en verde; `git grep` no encuentra credenciales en lo añadido. Verificación: salida de los comandos sin errores.

## Workflow follow-up

- Abrir PR a `main` desde la rama `feature/…`; archivar el change tras la revisión (crea el spec `access-persistence`).
- `add-container-images-compose-ci` (tarea 1.3) puede marcar E1-1.2 como aplicado: añadirá `prisma generate` al Dockerfile (tarea 4.1) y un servicio PostgreSQL a CI para los tests de integración.
