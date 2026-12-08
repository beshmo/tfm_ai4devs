# Design

## Context

Estado actual: `apps/api`, `apps/web` y `packages/shared` solo tienen un `package.json` sin dependencias ni scripts; el `test` raíz es un marcador; ESLint (`eslint.config.mts`) usa solo `js/recommended` y `typescript-eslint/recommended`; lint-staged aplica `eslint --fix` a `*.ts`. Fuentes: ticket E1-1.1, `docs/arquitectura.md` §5.1 y §5.7, ADR-0002 y `docs/api/openapi.yaml` (esquema `Error`, `GET /health`). Ver proposal.md para la motivación.

## Goals / Non-Goals

**Goals:**

- Una API NestJS que compila, arranca y responde a `health`, con el formato de error definitivo.
- Fronteras de capas comprobadas por lint desde el primer commit.
- Suite de tests real conectada a `pnpm test` y al hook `pre-commit`.

**Non-Goals:**

- Prisma, sesión, validación con zod, `SessionGuard`, throttling y `X-Client-Date`: llegan en E1-1.2 a E1-1.5.
- Contenido de `packages/shared` (`kernel`, `contracts`).
- Imágenes Docker y CI.

## Decisions

1. **Estructura:** `src/main.ts` (arranque), `src/app.module.ts` y, bajo `interface/`, `health/` (controlador) y `errors/` (filtro). `domain/`, `application/` e `infrastructure/` quedan con su `.gitkeep` salvo lo que el error filter necesite. Un `bootstrap` reutilizable (`configureApp(app)`) aplica prefijo, límites y filtro, y lo usan `main.ts` y los tests de contrato, para probar la misma configuración que se despliega.
2. **Prefijo `/api`:** `app.setGlobalPrefix('api')`, coherente con `servers: /api` de OpenAPI y con el proxy de nginx.
3. **Errores:** un `AllExceptionsFilter` global que mapea `HttpException`, `PayloadTooLargeException` (de body-parser) y cualquier otro error al esquema `Error`; los no controlados devuelven `INTERNAL_ERROR` con mensaje genérico y se registran en el servidor. Los errores de dominio (`DomainErrorFilter` de §5.7) se añadirán cuando existan; el filtro deja un punto de extensión. Alternativa descartada: solo `ExceptionFilter` por controlador, que dejaría rutas sin cubrir (404, 413).
4. **413:** límite de 100 kB (`100kb`) en el parser JSON de Nest (`app.useBodyParser('json', { limit })`) y mapeo del error `entity.too.large` al código `PAYLOAD_TOO_LARGE`.
5. **415:** un middleware/guard global que, si la petición tiene cuerpo (`Content-Length` > 0 o `Transfer-Encoding`), exige `application/json`. Se ejecuta antes del parser para no leer cuerpos ajenos. Alternativa: solo el parser, que ignora otros tipos sin error.
6. **Límites de capas:** `no-restricted-imports` de ESLint (sin dependencia extra) con `patterns` para `@nestjs/*` y `@prisma/client` sobre `apps/api/src/{domain,application}/**`. `eslint-plugin-boundaries` se evalúa cuando existan los límites de `packages/shared` (arquitectura §5.1); hoy no compensa. La regla se prueba con un test que ejecuta el CLI real de ESLint (`--stdin --stdin-filename`) en un proceso aparte sobre código de ejemplo, así se usa la misma configuración del repositorio; la API de ESLint no sirve dentro de Jest porque su sandbox impide cargar `jiti`, necesario para `eslint.config.mts`.
7. **Tests:** Jest con `ts-jest` en `apps/api`; unitarios junto al código (`*.spec.ts`) y contrato en `apps/api/test/*.e2e-spec.ts` con supertest. La raíz delega con `pnpm -r test`, de modo que solo falla si falla algún paquete. Los paquetes sin tests (`web`, `shared`) declaran `test` con `--passWithNoTests` o no lo declaran.
8. **`@diario/shared` no se toca:** `api` aún no lo importa y un `tsconfig.json` sin ficheros de entrada hace fallar `tsc` (TS18003); se añadirá cuando `kernel` tenga contenido.
9. **NestJS 11 (CommonJS), no 12:** NestJS 12 se publica solo como ESM y Jest únicamente puede cargarlo en Node 24.9+ (documentación de migración de NestJS); el entorno usa Node 22 y ADR-0001 fija Jest. Se subirá a 12 cuando se adopte Node 24 o se revise el runner de tests.
10. **TDD:** los tests de `health`, `413`, `415`, `404`, `500` y de la regla de lint se escriben primero y se ven fallar (DoD del ticket).

## Risks / Trade-offs

- [`pre-commit` ejecuta `pnpm test` y puede volverse lento] → mantener los tests de contrato sin base de datos hasta E1-1.2; revisar si superan unos segundos.
- [Interacción entre el parser de Nest y el middleware de 415] → cubierta por tests de contrato que prueban cuerpo grande con y sin `Content-Type` correcto.
- [El `.gitkeep` de capas vacías convive con código nuevo] → se eliminan solo en carpetas que reciban ficheros.
- [Versiones de NestJS/Jest/ESLint 10 incompatibles entre sí] → NestJS 11 con `ts-jest`; comprobar `pnpm eslint .` y `pnpm test` antes de dar por cerrada la tarea.
- [`pnpm install` falla con `ERR_PNPM_IGNORED_BUILDS` por `@parcel/watcher`] → declarado `allowBuilds: false` en `pnpm-workspace.yaml`; solo se usa en `nest start --watch`.

## Open Questions

- Cuándo subir a NestJS 12 (requiere Node 24.9+ o cambiar de runner de tests).
