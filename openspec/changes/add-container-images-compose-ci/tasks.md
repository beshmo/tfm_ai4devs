# Tasks

## 1. Prerrequisitos y base de contexto

- [ ] 1.1 Verificar que `apps/api` y `apps/web` tienen scripts `build`/`start`, `prisma/schema.prisma` y `GET /api/health`; si falta algo, parar y completar E1-1.1/E1-1.6. Verificación: `pnpm -r build` termina con éxito.
- [ ] 1.2 Crear `.dockerignore` raíz (`node_modules`, `dist`, `.git`, `e2e`, `docs`, `.env*` salvo `.env.example`). Verificación: `docker build` no envía `.git` ni `node_modules` en el contexto.

## 2. Imagen `api`

- [ ] 2.1 Escribir primero un script de comprobación (`docker run`/`docker history`) que falle: usuario no root, sin `typescript` ni `src/`, sin secretos en `ENV`. Verificación: el script falla sin Dockerfile.
- [ ] 2.2 Crear `apps/api/Dockerfile` multi-etapa (`deps`, `build`, `prod-deps`, `runtime`) con base fijada y usuario no root. Verificación: `docker build -f apps/api/Dockerfile .` termina y el script de 2.1 pasa.
- [ ] 2.3 Comprobar que la imagen arranca y responde. Verificación: `docker run` con las variables necesarias y `curl /api/health` devuelve 200.

## 3. Imagen `web`

- [ ] 3.1 Escribir la comprobación que falle: fallback SPA (`/tasks` → 200 con `index.html`), proxy `/api` y ausencia de `node`. Verificación: falla sin imagen.
- [ ] 3.2 Crear `apps/web/nginx.conf` y `apps/web/Dockerfile` multi-etapa (build Vite + nginx sin privilegios). Verificación: `docker build -f apps/web/Dockerfile .` y las comprobaciones de 3.1 pasan.

## 4. docker compose

- [ ] 4.1 Crear `.env.example` con claves vacías (`DATABASE_URL`, `SESSION_SECRET`, `POSTGRES_*`, `SEED_USER1_PASSWORD`, `SEED_USER2_PASSWORD`), sin ningún valor real. Verificación: `grep` confirma que no hay valores asignados.
- [ ] 4.2 Crear `deploy/compose/docker-compose.yml` con `postgres` (healthcheck, volumen, sin puertos), `migrate-seed`, `api` y `web` (único puerto 8080), con `${VAR:?}` en las variables obligatorias. Verificación: `docker compose config` valida y falla con un mensaje claro si falta una variable.
- [ ] 4.3 Probar el arranque completo y la idempotencia. Verificación: `docker compose up --build` deja `http://localhost:8080` operativo, y un segundo `up` sobre el volumen existente no duplica el seed.
- [ ] 4.4 Documentar en el README (español) el arranque con compose y en `CLAUDE.md` los comandos de build/compose, sin contraseñas. Verificación: seguir el README desde un clon limpio funciona.

## 5. Workflow de GitHub Actions

- [ ] 5.1 Crear `.github/workflows/images.yml` con matriz `api`/`web`, `permissions: contents: read` por defecto y `packages: write` solo en el job de publicación, build en push/PR y push a GHCR solo en `main` con tag = SHA. Verificación: `actionlint` pasa y un PR construye sin publicar.
- [ ] 5.2 Verificar la publicación real tras el merge a `main`. Verificación: las imágenes `api:<sha>` y `web:<sha>` aparecen en GHCR y se pueden hacer `docker pull`.
- [ ] 5.3 Documentar en el README cómo localizar el tag (SHA) y la visibilidad del paquete. Verificación: el comando documentado descarga la imagen.

## Workflow follow-up

- Archivar el change cuando se cumplan los requisitos de revisión del proyecto.
