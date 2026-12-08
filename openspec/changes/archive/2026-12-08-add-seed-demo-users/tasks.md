# Tasks

## 1. Preparación

- [x] 1.1 Crear la rama `feature/seed-demo-users` desde `main` y verificar con `git branch --show-current`.
- [x] 1.2 Añadir `argon2` y `tsx` a `dependencies` de `apps/api` y aprobar en `pnpm-workspace.yaml` los _build scripts_ que pnpm pida (`argon2`, `esbuild`). Verificación: `pnpm install --frozen-lockfile` termina sin errores, `node -e "require('argon2')"` y `pnpm --filter @diario/api exec tsx --version` funcionan desde `apps/api`, y `pnpm --filter @diario/api --prod deploy` a un directorio temporal incluye `tsx`.
- [x] 1.3 Añadir `SEED_USER1_PASSWORD=` y `SEED_USER2_PASSWORD=` (vacías) a `.env.example`. Verificación: `grep -E '^SEED_USER[12]_PASSWORD=$' .env.example` devuelve las dos líneas y `grep -E '=.+' .env.example` no devuelve nada.

## 2. Configuración del seed (TDD)

- [x] 2.1 Escribir `test/seed-config.spec.ts` (unitario): con ambas variables devuelve la configuración; con una ausente, con una vacía o con ambas ausentes lanza un error cuyo mensaje nombra cada variable que falta y no incluye valores. Verificación: falla porque `prisma/seed-config.ts` no existe.
- [x] 2.2 Implementar `apps/api/prisma/seed-config.ts` (valida un objeto de entorno recibido por parámetro; no importa nada de `src/`). Verificación: `pnpm --filter @diario/api test:unit` en verde.

## 3. Seed idempotente (TDD)

- [x] 3.1 Escribir `test/integration/seed.int-spec.ts` con los escenarios de la spec: dos usuarias con `id` fijos; dos ejecuciones dejan las mismas filas y el mismo hash; el hash empieza por `$argon2id$`, no contiene la contraseña y verifica con `argon2.verify`; cada usuaria con su contraseña; rotación de la contraseña de `demo` sin tocar `demo2`; recuperación tras vaciar `app_user`. Usa `resetDatabase()` en `beforeEach` y contraseñas generadas por ejecución. Verificación: `pnpm --filter @diario/api test:integration` falla porque el _seed_ no existe (evidencia en la descripción del commit o la PR).
- [x] 3.2 Implementar `apps/api/prisma/seed.ts` con `runSeed(prisma, config)`: constantes de las dos usuarias (UUID fijos y `username`), `upsert` por `username`, hash con `argon2` Argon2id y sin reescribir el hash si `argon2.verify` acepta la contraseña; no importa nada de `src/`. Verificación: los tests de 3.1 en verde.
- [x] 3.3 Escribir `test/integration/seed-main.int-spec.ts` que ejecuta `tsx prisma/seed.ts` como proceso hijo contra la base temporal: sin variables, sale con código distinto de cero, menciona las variables y no escribe en la base; con variables, la salida no contiene contraseñas ni hashes. Verificación: falla antes de 3.4.
- [x] 3.4 Añadir al final de `prisma/seed.ts` el punto de entrada (solo cuando es el módulo principal): lee `process.env`, valida con `seed-config.ts`, usa su propio `PrismaClient`, lo desconecta siempre, imprime una línea por usuaria sin secretos y fija el código de salida. Verificación: los tests de 3.3 en verde.

## 4. Scripts y comprobación manual

- [x] 4.1 Añadir el script `db:seed` (`tsx prisma/seed.ts`) a `apps/api/package.json` y el destino `db-seed` al `Makefile`. Verificación: `make help` lista `db-seed`.
- [x] 4.2 Comprobar que `make typecheck`, `make lint` y `make format-check` tratan `prisma/seed.ts` de forma consciente (cubierto o excluido a propósito) y sin errores. Verificación: los tres destinos en verde.
- [x] 4.3 Con `postgres` levantado y las dos variables definidas solo en el entorno de la sesión (la propietaria facilita las contraseñas; no se escriben en ningún fichero): `make db-migrate && make db-seed` dos veces. Verificación: `app_user` tiene exactamente dos filas, `demo` y `demo2`, con `password_hash` que empieza por `$argon2id$`, y la segunda ejecución no cambia `password_hash`.
- [x] 4.4 Ejecutar `make db-seed` sin las variables. Verificación: sale con error que las nombra y no cambia la base.

## 5. Documentación y coordinación

- [x] 5.1 Actualizar `CLAUDE.md` (comandos `db:seed`/`make db-seed`, variables `SEED_USER1_PASSWORD` y `SEED_USER2_PASSWORD`, `tsx` como dependencia de producción y por qué: lo ejecuta la imagen `api`). Verificación: los comandos documentados se ejecutan tal cual y `pnpm prettier --check .` pasa.
- [x] 5.2 Mencionar en el README solo los nombres de usuario `demo` y `demo2`, sin contraseñas. Verificación: `git grep` no encuentra ninguna contraseña en lo añadido y `pnpm prettier --check .` pasa.
- [x] 5.3 Anotar en `openspec/changes/add-container-images-compose-ci/tasks.md` (4.1) que `migrate-seed` ejecuta `tsx prisma/seed.ts`, que `prisma/` (con `seed.ts` y las migraciones) debe copiarse a la etapa `runtime`, que `argon2` y `tsx` deben funcionar en la imagen y que `check-image.sh` debe seguir pasando. Verificación: la nota aparece en la tarea y `openspec validate add-container-images-compose-ci` no da errores.

## 6. Comprobación final

- [x] 6.1 Con `postgres` levantado: `make validate`, `make test` y `make test-integration` en verde; `git grep` no encuentra contraseñas en lo añadido. Verificación: salida de los comandos sin errores.

## Workflow follow-up

- Archivar el change cuando se cumplan los requisitos de revisión del proyecto.
