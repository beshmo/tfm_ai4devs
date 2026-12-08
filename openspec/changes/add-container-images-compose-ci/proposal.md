# Proposal

## Why

`docs/arquitectura.md` §8 y ADR-0001 exigen imágenes Docker de `api` y `web`, un `docker compose` reproducible para la persona revisora externa y un pipeline de CI que publique las imágenes, pero hoy no existe ningún `Dockerfile`, `docker-compose.yml` ni workflow. Se decide además que las imágenes usen [builds multi-etapa](https://docs.docker.com/build/building/multi-stage/) para que la imagen final lleve solo lo necesario en ejecución.

## What Changes

- Un `Dockerfile` multi-etapa por aplicación (`apps/api/Dockerfile`, `apps/web/Dockerfile`), con contexto de build en la raíz del monorepo y un `.dockerignore` raíz.
- `api`: etapas de dependencias, build (incluye `prisma generate`) y runtime mínimo, con usuario no root.
- `web`: etapa de build con Vite y etapa final nginx sin privilegios que copia el `apps/web/nginx.conf` aportado por E1-1.6.
- Integración en el `docker-compose.yml` existente: servicio de arranque `migrate-seed` (migraciones + seed idempotente), `depends_on` con condiciones y healthchecks.
- `.github/workflows/images.yml`: construye las imágenes en cada push/PR y las publica en GHCR solo desde `main`, con el SHA del commit como tag.
- Documentación en español de lo que añade (tag de imágenes, visibilidad en GHCR) y comandos en `CLAUDE.md`.

**Fuera de este change** (pertenecen a tickets del backlog): `apps/web/nginx.conf` y los servicios `api` y `web` base de compose (E1-1.6); el servicio `postgres` y `.env.example` (E1-1.2); el seed (E1-1.3).

No hay cambios **BREAKING**. No se automatiza el despliegue a DOKS ni se escriben manifiestos de `deploy/k8s` (ADR-0001).

## Capabilities

### New Capabilities

- `container-images`: forma y garantías de las imágenes `api` y `web` (multi-etapa, mínimas, no root, sin secretos, sin dependencias de desarrollo).
- `compose-environment`: orden de arranque del entorno compose: migraciones y seed idempotente antes de `api`, y `web` solo cuando `api` está sana.
- `image-ci-pipeline`: construcción de las imágenes en CI y publicación en GHCR solo desde `main`, sin desplegar.

### Modified Capabilities

<!-- Ninguna: monorepo-structure ya reserva deploy/compose y .github/workflows. -->

## Impact

- Archivos nuevos: `apps/api/Dockerfile`, `apps/web/Dockerfile`, `.dockerignore`, `.github/workflows/images.yml`. Se modifica `deploy/compose/docker-compose.yml`.
- **Requisitos previos**: `scaffold-api-skeleton` (E1-1.1) aplicado; para `web` y compose, E1-1.6 (`apps/web`, `nginx.conf`), E1-1.2 (Prisma, `postgres`, `.env.example`) y E1-1.3 (seed).
- **Orden**: el DoD de E1-1.6 (`docker compose up` sirve la SPA) necesita el Dockerfile de `web`; los grupos 1 a 3 de este change se aplican antes de cerrar E1-1.6.
- Dependencias externas: Docker, imágenes base oficiales (`node`, `nginx`), GHCR.
- Seguridad (OWASP): A05 (no root, base mínima), A06 (imágenes base fijadas), A08 (imágenes solo desde CI), A02/RNF-7 (sin secretos en imagen ni repo).
