# Proposal

## Why

`apps/api` es hoy una carpeta vacía con un `package.json` sin dependencias, y el resto del backlog (E1-1.2 en adelante) y el change `add-container-images-compose-ci` necesitan una aplicación NestJS que compile, arranque y se pruebe. El ticket E1-1.1 del backlog fija ese esqueleto; hacerlo ahora desbloquea Prisma, la sesión y los Dockerfiles.

## What Changes

- Aplicación NestJS en `apps/api` con las cuatro capas (`domain`, `application`, `infrastructure`, `interface`), `main.ts` con prefijo global `/api` y puerto por variable de entorno.
- `GET /api/health` sin sesión, que responde `200 {"status":"ok"}`.
- Filtro global de errores que responde siempre con el esquema `Error` de `docs/api/openapi.yaml`, incluidos `413 PAYLOAD_TOO_LARGE` (cuerpo > 100 kB), `415 UNSUPPORTED_MEDIA_TYPE` (cuerpo que no es `application/json`) y `500 INTERNAL_ERROR`, sin trazas (OWASP A05).
- Regla de ESLint de límites de importación: `domain/` y `application/` no pueden importar `@nestjs/*` ni `@prisma/client`.
- Jest para unitarios y Jest + supertest para contrato; `pnpm test` pasa a ejecutar la suite real y `CLAUDE.md` actualiza su sección de comandos.
- Paquete `@diario/shared` con la configuración mínima de TypeScript que `api` necesita para compilar; sus entradas `kernel` y `contracts` siguen vacías.
- **BREAKING (interno)**: se elimina el requisito de `monorepo-structure` que prohibía código y dependencias, y el script `test` raíz deja de ser un marcador.

Fuera de alcance: Prisma y PostgreSQL (E1-1.2), seed (E1-1.3), sesión y login (E1-1.4/E1-1.5), `apps/web` (E1-1.6), Dockerfiles, compose y CI.

## Capabilities

### New Capabilities

- `api-skeleton`: comportamiento base de la API: prefijo `/api`, `health`, formato único de error, límites de cuerpo y tipo de contenido, y límites de dependencias entre capas.

### Modified Capabilities

- `monorepo-structure`: se elimina el requisito "No application code or dependencies", que solo valía durante el scaffolding de carpetas.

## Impact

- Código nuevo: `apps/api/src/**`, `apps/api/test/**`, `apps/api/tsconfig*.json`, `nest-cli.json`, config de Jest, `packages/shared/tsconfig.json`.
- Raíz: dependencias de desarrollo (NestJS, Jest, supertest, plugin de límites de ESLint), `eslint.config.mts`, script `test`, `pnpm-lock.yaml`, `CLAUDE.md`.
- Hooks: `pre-commit` pasa a ejecutar tests reales; conviene que sean rápidos.
- Desbloquea E1-1.2, E1-1.6 y el change `add-container-images-compose-ci`.
