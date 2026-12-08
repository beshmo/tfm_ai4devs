# Proposal

## Why

`docs/arquitectura.md` §8 y ADR-0001 exigen imágenes Docker de `api` y `web`, un `docker compose` reproducible para la persona revisora externa y un pipeline de CI que publique las imágenes, pero hoy no existe ningún `Dockerfile`, `docker-compose.yml` ni workflow. Se decide además que las imágenes usen [builds multi-etapa](https://docs.docker.com/build/building/multi-stage/) para que la imagen final lleve solo lo necesario en ejecución.

## What Changes

- Un `Dockerfile` multi-etapa por aplicación (`apps/api/Dockerfile`, `apps/web/Dockerfile`), con contexto de build en la raíz del monorepo y un `.dockerignore` raíz.
- `api`: etapas de dependencias, build (incluye `prisma generate`) y runtime mínimo, con usuario no root.
- `web`: etapa de build con Vite y etapa final nginx que sirve la SPA, hace `proxy_pass` de `/api` y cae a `index.html` (`apps/web/nginx.conf`).
- `deploy/compose/docker-compose.yml` con `postgres`, un servicio de arranque `migrate-seed` (migraciones + seed idempotente), `api` y `web`, y la plantilla `.env.example` con valores vacíos.
- `.github/workflows/images.yml`: construye las imágenes en cada push/PR y las publica en GHCR solo desde `main`, con el SHA del commit como tag.
- Documentación en español del arranque con compose (README) y actualización de `CLAUDE.md` con los comandos.

No hay cambios **BREAKING**. No se automatiza el despliegue a DOKS ni se escriben manifiestos de `deploy/k8s` (ADR-0001).

## Capabilities

### New Capabilities

- `container-images`: forma y garantías de las imágenes `api` y `web` (multi-etapa, mínimas, no root, sin secretos, sin dependencias de desarrollo).
- `compose-environment`: arranque local y de la persona revisora con un solo `docker compose up`, incluidos migraciones, seed idempotente y un único origen para el navegador.
- `image-ci-pipeline`: construcción de las imágenes en CI y publicación en GHCR solo desde `main`, sin desplegar.

### Modified Capabilities

<!-- Ninguna: monorepo-structure ya reserva deploy/compose y .github/workflows. -->

## Impact

- Archivos nuevos: `apps/api/Dockerfile`, `apps/web/Dockerfile`, `apps/web/nginx.conf`, `.dockerignore`, `deploy/compose/docker-compose.yml`, `.env.example`, `.github/workflows/images.yml`.
- **Requisito previo**: el scaffolding de `apps/api` (E1-1.1) y `apps/web` (E1-1.6) con scripts `build`/`start`, `prisma/schema.prisma` y `GET /api/health`. Sin ellos los Dockerfiles no se pueden verificar.
- Dependencias externas: Docker, imágenes base oficiales (`node`, `nginx`, `postgres`), GHCR.
- Seguridad (OWASP): A05 (no root, base mínima), A06 (imágenes base fijadas), A08 (imágenes solo desde CI), A02/RNF-7 (sin secretos en imagen ni repo).
