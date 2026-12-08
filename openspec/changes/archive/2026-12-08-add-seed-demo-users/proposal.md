# Proposal

## Why

Las tablas de acceso ya existen (E1-1.2), pero la base queda vacía: sin las dos usuarias de prueba (`demo` y `demo2`) no se puede probar el login (E1-1.4), ni el aislamiento entre usuarias (E1-1.5), ni arrancar `docker compose` para la persona revisora. El _seed_ tiene que ser idempotente porque el volumen de PostgreSQL en Kubernetes puede perderse y hay que regenerar los datos (ADR-0001). Además, el change `add-container-images-compose-ci` necesita un _seed_ ejecutable para el servicio `migrate-seed` (tareas 4.1 y 4.3). El ticket E1-1.3 del backlog lo entrega.

## What Changes

- Un _seed_ que crea las dos usuarias de prueba, `demo` y `demo2`, con identificadores (UUID) fijos y `upsert`, de modo que ejecutarlo varias veces deja exactamente las mismas filas.
- Las contraseñas llegan solo por `SEED_USER1_PASSWORD` y `SEED_USER2_PASSWORD` y se guardan únicamente como hash Argon2id (OWASP A02). Si falta alguna, el _seed_ termina con un error que nombra la variable, sin escribir nada. Ninguna contraseña se escribe en el repositorio, en `.env.example`, en los tests ni en la documentación (RNF-7).
- El _seed_ vive en `apps/api/prisma/seed.ts` y se ejecuta con `tsx`, que pasa a ser dependencia de producción para poder correrlo dentro de la imagen `api` (servicio `migrate-seed`). No importa nada de `src/`, porque la imagen no lleva `src/` (spec `container-images`).
- Script `db:seed` en `apps/api` (`tsx prisma/seed.ts`) y destino `db-seed` en el `Makefile`; `.env.example` añade `SEED_USER1_PASSWORD` y `SEED_USER2_PASSWORD` vacías.
- Tests de integración contra PostgreSQL real: idempotencia, contraseña solo como hash verificable, error claro sin variables y no sobrescribir un hash válido en una segunda ejecución.
- Documentación: `CLAUDE.md` (comandos) y README (solo nombra los usuarios `demo` y `demo2`). La ruta `prisma/seed.ts` del ticket y del modelo de datos §9 se respeta.

Fuera de alcance: datos de tareas, competencias, entradas y objetivos (llegan con E4-1.1 y E5-1.1, que amplían este _seed_), el caso de uso `Login`, el puerto `PasswordHasher` y su adaptador `Argon2PasswordHasher` en `src/` (E1-1.4), el servicio `migrate-seed` de compose (`add-container-images-compose-ci`, 4.1).

## Capabilities

### New Capabilities

- `seed-data`: datos semilla idempotentes de las dos usuarias de prueba, con contraseñas tomadas del entorno y guardadas solo como hash Argon2id.

### Modified Capabilities

<!-- Ninguna: access-persistence no cambia; el _seed_ usa `app_user` tal como está. -->

## Impact

- Código nuevo: `apps/api/prisma/seed.ts` y `apps/api/prisma/seed-config.ts`, tests en `apps/api/test/`, scripts de `apps/api/package.json`, `Makefile`, `.env.example`.
- Dependencias nuevas de producción: `argon2` (binario precompilado) y `tsx` (ejecuta el _seed_ TypeScript sin compilarlo; lleva `esbuild`). Ambos pueden necesitar aprobar su _build script_ en `pnpm-workspace.yaml`; `pnpm-lock.yaml`.
- Desbloquea E1-1.4 (login contra usuarias reales) y las tareas 4.1 y 4.3 de `add-container-images-compose-ci`. Esta última deberá copiar `prisma/` y las dependencias de producción (con `tsx`) a la imagen `api` y ejecutar `tsx prisma/seed.ts` (ver `design.md`, decisión 1).
- Seguridad (OWASP): A02 (Argon2id, sin texto plano), A05 (sin credenciales por defecto: sin variable, falla), A09 (el _seed_ no registra contraseñas ni hashes).
