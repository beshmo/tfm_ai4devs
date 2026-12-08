# Design

## Context

Estado actual (E1-1.1 aplicado): `apps/api` es NestJS 11 en CommonJS con Jest 30 en dos proyectos (`unit`, `contract`); `apps/api/prisma/` y `deploy/compose/` están vacíos; no hay `.env.example`. `pnpm test` lo ejecuta el hook `pre-commit` y no requiere ningún servicio externo. El esquema Prisma ya está diseñado en `docs/modelo-de-datos.md` §4 (con `provider = "prisma-client-js"` y `url = env("DATABASE_URL")` en el `datasource`); aquí solo se materializan `AppUser` y `Session`. Motivación y alcance: ver `proposal.md`; requisitos: ver `specs/access-persistence/spec.md`.

## Goals / Non-Goals

**Goals:**

- Dejar `prisma generate`, `prisma migrate deploy` y los tests de integración funcionando de forma reproducible en local y, después, en CI y en las imágenes.
- Que la base de tests de integración sirva tal cual a E1-1.3, E1-1.4 y E1-1.5.

**Non-Goals:**

- Repositorios o puertos de dominio (llegan con cada caso de uso); `PrismaService` de Nest solo cuando E1-1.3/E1-1.4 lo necesiten.
- Servicios `api`/`web`/`migrate-seed` de compose y CI de integración (otros tickets y el change de contenedores).

## Decisions

1. **Prisma 6 (generador `prisma-client-js`), no Prisma 7.** El modelo de datos aprobado está escrito para Prisma 6 (`url` en el `datasource`, cliente en `node_modules`). Prisma 7 mueve la URL a `prisma.config.ts`, exige _driver adapters_ y su generador nuevo apunta a ESM, lo que choca con NestJS 11 en CommonJS y con Jest (misma clase de problema que NestJS 12, ver `CLAUDE.md`). Alternativa: Prisma 7 y reescribir §4 del modelo; se descarta por coste sin beneficio en el MVP. Se fija la versión mayor (`^6`) y se revisará al cambiar de runtime.
2. **`.env.example` en la raíz; compose en `deploy/compose/`.** Variables: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `DATABASE_URL`, todas vacías. Se usa con `docker compose --env-file .env -f deploy/compose/docker-compose.yml up -d postgres` (se documenta en `CLAUDE.md`; el README lo recoge E1-1.6/E1-7). `.env` se añade a `.gitignore` (hoy no está). `DATABASE_URL` se escribe completa en `.env` y no se interpola en el compose, para que una sola fuente alimente la API y la CLI de Prisma.
3. **Imagen `postgres:17-alpine` con versión fija, puerto publicado solo en `127.0.0.1`.** Volumen con nombre `pgdata`; `healthcheck` con `pg_isready`. Sin valores por defecto para usuario ni contraseña: si falta la variable, `compose` falla (`${VAR:?}`), de modo que nunca arranca con credenciales supuestas (OWASP A05, RNF-7). La versión mayor debe ser la que use el `StatefulSet` de DOKS; se anota para la fase de Kubernetes.
4. **Migración `add_auth` generada con `prisma migrate dev --create-only --name add_auth`** y revisada a mano. Prisma genera `@default(uuid())` en cliente, no en SQL; el modelo de datos pide `gen_random_uuid()` en la base (§3.2), así que se añade `DEFAULT gen_random_uuid()` en el SQL de la migración y se declara en el esquema como `@default(dbgenerated("gen_random_uuid()"))` para que no haya deriva. `gen_random_uuid()` es nativo desde PostgreSQL 13, sin extensión. Alternativa: dejar `uuid()` de Prisma; se descarta porque las inserciones SQL directas (tests, _seed_ ajeno al cliente) quedarían sin `id`. **Esto desvía el `@default(uuid())` de §4 del modelo: se actualiza el modelo de datos en el mismo change** (nota en las tareas).
5. **Tests de integración como tercer proyecto de Jest** (`integration`, `test/**/*.int-spec.ts`, `maxWorkers: 1` en ese proyecto, `testTimeout` mayor). Script propio `test:integration`. **`pnpm test` no los ejecuta:** el hook `pre-commit` no debe depender de Docker; el proyecto `integration` se excluye del script `test` (`--selectProjects unit contract`) y se corre con `pnpm --filter @diario/api test:integration`. CI los ejecutará con un servicio PostgreSQL (se anota para el change de CI; no se añade aquí). Alternativa: incluirlos en `pnpm test` y fallar sin base; se descarta porque rompería commits sin Docker.
6. **Base aislada por ejecución.** `globalSetup` conecta a la base de mantenimiento con `DATABASE_URL`, crea `diario_test_<uuid corto>`, ejecuta `prisma migrate deploy` contra ella (variable `DATABASE_URL` sustituida solo en el entorno del proceso hijo) y publica su URL en `process.env.TEST_DATABASE_URL`; `globalTeardown` fuerza `DROP DATABASE … WITH (FORCE)`. Esto ejercita las migraciones reales, no `db push`. Limpieza entre tests: helper `resetDatabase()` con `TRUNCATE app_user, session RESTART IDENTITY CASCADE` en `beforeEach` (la lista de tablas se obtiene de `pg_tables` del esquema `public`, excluyendo `_prisma_migrations`, para que las historias futuras no tengan que mantenerla). Alternativa: transacción con _rollback_ por test; se descarta porque los adaptadores posteriores abrirán sus propias transacciones (ID secuenciales, RF-15). Si falta `DATABASE_URL`, el arranque falla con un mensaje que lo dice, nunca usa un valor por defecto.
7. **El test de unicidad se escribe antes que la migración** (TDD): primero `schema.prisma` mínimo + arnés + test, que falla porque no existe `app_user`; luego la migración lo hace pasar. Se usa el cliente generado (`PrismaClient` con `datasourceUrl` de `TEST_DATABASE_URL`) para el caso de unicidad y SQL directo (`$queryRaw`) para comprobar defaults, el índice y `session`.
8. **Comprobación de deriva** con `prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <base temporal> --exit-code`, ejecutada dentro de un test de integración con una segunda base temporal vacía como _shadow_ (el _shadow_ debe estar vacío y distinto de la base de la suite, que ya tiene las migraciones aplicadas); el helper del arnés que crea bases temporales sirve para ambas. Código de salida `2` = deriva. Alternativa: solo `migrate status`; no detecta un esquema editado sin migración.
9. **Dependencias:** `@prisma/client` en `dependencies` y `prisma` en `devDependencies`; `pg` como devDependency solo para el arnés (crear/borrar la base y `TRUNCATE`), sin pasar por Prisma. `prisma generate` se ejecuta en `postinstall` de `apps/api` para que `pnpm install` deje el cliente listo para los tests; en el Dockerfile se añadirá explícitamente (change de contenedores). pnpm exige aprobar los _build scripts_: se añaden `prisma`, `@prisma/client` y `@prisma/engines` a `allowBuilds` de `pnpm-workspace.yaml`.
10. **Capas:** nada de Prisma entra en `domain/` ni `application/`; el esquema, la migración y el arnés viven en `apps/api/prisma/` y `apps/api/test/integration/`. La regla de ESLint existente ya lo protege.

## Risks / Trade-offs

- [Los tests de integración no corren en `pre-commit`] → quedan fuera de `pnpm test`; el change de CI debe ejecutarlos, y `tasks.md` exige correrlos a mano antes de cerrar este change.
- [Docker no disponible para quien revise o para el entorno de desarrollo] → alternativa documentada: cualquier PostgreSQL ≥ 13 accesible por `DATABASE_URL`; el arnés solo necesita permiso `CREATEDB`.
- [`gen_random_uuid()` exige PostgreSQL ≥ 13] → imagen fijada a 17.
- [`TRUNCATE` sobre todas las tablas de `public` borra datos si se apunta a la base equivocada] → el arnés solo trunca la base temporal `diario_test_*` y aborta si el nombre de la base conectada no empieza por ese prefijo.
- [Prisma 6 pasará a mantenimiento] → decisión revisable; el cambio a 7 es un change aparte junto con la migración a ESM.
- [`postinstall` con `prisma generate` ralentiza `pnpm install` y falla sin motores descargados] → aceptable; los motores se descargan en la misma instalación.

## Migration Plan

1. Aplicar el change en una rama `feature/…` (no en `main`).
2. `docker compose … up -d postgres`, `pnpm --filter @diario/api db:migrate:deploy`, `pnpm --filter @diario/api test:integration`.
3. Retroceso: las migraciones son nuevas y no hay datos reales; basta con revertir el commit y borrar el volumen `pgdata`.
