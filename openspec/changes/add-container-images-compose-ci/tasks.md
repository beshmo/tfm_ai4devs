# Tasks

## 1. Prerrequisitos y base de contexto

- [x] 1.1 Verificar que `scaffold-api-skeleton` (E1-1.1) está aplicado (`apps/api` con scripts `build`/`start` y `GET /api/health`). Verificación: `pnpm --filter @diario/api build` termina con éxito.
- [x] 1.2 Crear `.dockerignore` raíz (`node_modules`, `dist`, `.git`, `e2e`, `docs`, `.env*` salvo `.env.example`). Verificación: `docker build` no envía `.git` ni `node_modules` en el contexto.
- [ ] 1.3 Antes de las tareas 3.x y 4.x (y de añadir `prisma generate` a 2.2), verificar que E1-1.2 (`prisma/schema.prisma`, `postgres`, `.env.example`), E1-1.3 (seed) y E1-1.6 (`apps/web`, `nginx.conf`, compose base) están aplicados; si falta algo, parar. Verificación: existen esos ficheros y `pnpm -r build` termina con éxito.

## 2. Imagen `api`

- [x] 2.1 Escribir primero un script de comprobación (`docker run`/`docker history`) que falle: usuario no root, sin `typescript` ni `src/`, sin secretos en `ENV`. Verificación: el script falla sin Dockerfile.
- [x] 2.2 Crear `apps/api/Dockerfile` multi-etapa (`deps`, `build`, `prod-deps`, `runtime`) con base fijada y usuario no root. Hasta que E1-1.2 aporte `prisma/schema.prisma` no incluye `prisma generate` (se añade entonces, ver 4.1). Verificación: `docker build -f apps/api/Dockerfile .` termina y el script de 2.1 pasa.
- [x] 2.3 Comprobar que la imagen arranca y responde. Verificación: `docker run` con las variables necesarias y `curl /api/health` devuelve 200.

## 3. Imagen `web`

- [x] 3.1 Escribir la comprobación que falle: fallback SPA (`/tasks` → 200 con `index.html`), proxy `/api` y ausencia de `node`. Verificación: falla sin imagen.
- [x] 3.2 Crear `apps/web/Dockerfile` multi-etapa (build Vite + nginx sin privilegios) que copia el `nginx.conf` de E1-1.6. Verificación: `docker build -f apps/web/Dockerfile .` y las comprobaciones de 3.1 pasan.

## 4. Integración en docker compose

- [ ] 4.1 Añadir al `docker-compose.yml` existente el servicio `migrate-seed` (imagen `api`, `prisma migrate deploy` + seed: `tsx prisma/seed.ts`, E1-1.3) y healthchecks de `postgres` y `api`. Verificación: `docker compose config` valida y `migrate-seed` termina con código 0 sobre una base vacía. Nota (E1-1.3): `prisma/` (con `seed.ts`, `seed-config.ts` y las migraciones) debe copiarse a la etapa `runtime`; `tsx` y `argon2` son dependencias de producción y deben funcionar en la imagen, y `check-image.sh` debe seguir pasando (`tsx` no arrastra `typescript`). Nota: el Dockerfile de `api` ya ejecuta `prisma generate` en la etapa `build` (E1-1.2); cuando `src/` use `@prisma/client`, la etapa `runtime` debe incluir el cliente generado (hoy `prod-deps` no lo copia).
- [ ] 4.2 Añadir los `depends_on` con condiciones (`service_healthy`, `service_completed_successfully`). Verificación: `docker compose up --build` arranca en orden y `web` no arranca hasta que `/api/health` responde 200; con una migración rota, `api` no arranca.
- [ ] 4.3 Probar la idempotencia. Verificación: un segundo `docker compose up` sobre el volumen sembrado no duplica datos ni falla.
- [ ] 4.4 Documentar en `CLAUDE.md` los comandos de build de imágenes y el orden de arranque, sin contraseñas. Verificación: los comandos documentados se ejecutan tal cual.

## 5. Workflow de GitHub Actions

- [x] 5.1 Crear `.github/workflows/images.yml` con matriz `api`/`web` (hasta E1-1.6 la matriz contiene solo `api`; `web` se añade entonces), `permissions: contents: read` por defecto y `packages: write` solo en el job de publicación, build en push/PR y push a GHCR solo en `main` con tag = SHA. Verificación: `actionlint` pasa y un PR construye sin publicar.
- [x] 5.2 Verificar la publicación real tras el merge a `main`. Verificación: las imágenes `api:<sha>` y `web:<sha>` aparecen en GHCR y se pueden hacer `docker pull`.
- [x] 5.3 Documentar en el README cómo localizar el tag (SHA) y la visibilidad del paquete. Verificación: el comando documentado descarga la imagen.

## Workflow follow-up

- Archivar el change cuando se cumplan los requisitos de revisión del proyecto.
