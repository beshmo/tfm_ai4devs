# Design

## Context

Estado actual: los paquetes `@diario/api`, `@diario/web` y `@diario/shared` solo tienen un `package.json` vacío; no hay lockfile de aplicación, código ni scripts. La arquitectura (`docs/arquitectura.md` §3, §8) fija: nginx sirve la SPA y hace de proxy de `/api` en compose (en DOKS lo hace el Ingress), un servicio de arranque ejecuta `prisma migrate deploy` + seed, y CI publica en GHCR con el SHA como tag. Ver proposal.md para la motivación.

## Goals / Non-Goals

**Goals:**

- Imágenes finales pequeñas, sin toolchain y sin root.
- Un `docker compose up` reproducible para la revisora externa.
- Las mismas imágenes valen para compose y para DOKS.

**Non-Goals:**

- Manifiestos de `deploy/k8s` y despliegue automatizado a DOKS.
- Lint, tests, E2E y `pnpm audit` en CI (otro change); aquí solo build y publicación.
- Firma de imágenes y escaneo de vulnerabilidades.

## Decisions

1. **Contexto de build en la raíz, Dockerfile por app.** Necesario para copiar `pnpm-lock.yaml`, el workspace y `packages/shared`. Alternativa descartada: Dockerfile en la raíz con `--target`, menos legible y acopla ambas apps.
2. **Etapas de `api`:** `deps` (`pnpm fetch`/`install --frozen-lockfile` con solo manifiestos, para cachear la capa), `build` (compila `shared`, `prisma generate`, `nest build`), `prod-deps` (`pnpm deploy --prod` de `@diario/api`) y `runtime` (`node:*-slim` fijada por versión, usuario `node`, `CMD ["node","dist/main.js"]`). Alternativa: distroless; se descarta por complicar el motor de Prisma y los comandos de migración.
3. **Misma imagen `api` para migraciones.** El servicio `migrate-seed` usa la imagen `api` con otro `command` (`prisma migrate deploy` + seed). Por eso `prisma` y el seed deben estar disponibles en la imagen; se resuelve incluyendo `prisma` en dependencias de producción. Alternativa: imagen aparte, más mantenimiento.
4. **`web`:** etapa `build` con Vite y etapa final `nginx:*-alpine` fijada, usuario no root (`nginxinc/nginx-unprivileged`, puerto 8080). `nginx.conf` con fallback a `index.html` y `proxy_pass http://api:3000` para `/api`. La URL de la API es relativa (`/api`), así que no se hornea configuración en build.
5. **Seguridad de la configuración.** Ninguna `ENV` sensible en las imágenes; compose usa `env_file`/variables de `.env`, con `${VAR:?}` para fallar si falta una obligatoria. `.env.example` solo lista claves vacías; las contraseñas de seed no se escriben en el repositorio (`SEED_USER1_PASSWORD`, `SEED_USER2_PASSWORD`).
6. **Orden de arranque en compose:** `postgres` con `healthcheck` → `migrate-seed` (`service_completed_successfully`) → `api` (healthcheck sobre `/api/health`) → `web`. Solo `web` publica puerto (8080).
7. **CI:** un solo workflow `images.yml` con matriz `[api, web]` y `docker/build-push-action` con caché de GitHub Actions; en PR/rama solo `push: false`, en `main` login a GHCR con `GITHUB_TOKEN` y tag = `${{ github.sha }}`. Acciones fijadas por versión mayor (mejor por SHA). Alternativa: Buildx bake, innecesario con dos imágenes.

## Risks / Trade-offs

- [Los Dockerfiles dependen de un scaffolding inexistente] → el change se aplica tras E1-1.1 y E1-1.6; las tareas empiezan verificando esos requisitos.
- [`prisma` en dependencias de producción engorda la imagen `api`] → aceptable por simplicidad; se revisa si el tamaño molesta.
- [`pnpm deploy` y workspaces con `shared` compilado pueden fallar según la config de exports] → probar el build pronto y ajustar el `exports` de `shared`.
- [Tags solo por SHA dificultan despliegues manuales] → se documenta cómo obtener el SHA; añadir `latest` queda fuera.
- [Paquetes GHCR privados por defecto] → documentar la visibilidad o el `imagePullSecret` en el change de k8s.

## Open Questions

- Versión exacta de Node LTS y de nginx a fijar (se decide al aplicar, según el `engines` del scaffolding).
