# Tasks

## 1. Dependencias y configuración base

- [x] 1.1 Añadir en `apps/api` las dependencias de NestJS (core, common, platform-express, reflect-metadata, rxjs) y de desarrollo (typescript, @nestjs/cli, @nestjs/testing, jest, ts-jest, supertest, tipos), con scripts `build`, `start`, `start:dev` y `test`. Verificación: `pnpm install --frozen-lockfile` termina sin errores y `pnpm --filter @diario/api build` compila el módulo vacío.
- [x] 1.2 Crear `tsconfig.json`, `tsconfig.build.json` y `nest-cli.json` en `apps/api` (`packages/shared` no se toca hasta que tenga contenido). Verificación: `pnpm --filter @diario/api exec tsc --noEmit` termina con código 0.

## 2. Health y arranque (TDD)

- [x] 2.1 Escribir el test de contrato de `GET /api/health` (200, `{"status":"ok"}`, sin sesión) y el de ruta inexistente (404 `NOT_FOUND`) y verlos fallar. Verificación: `pnpm --filter @diario/api test` falla por las razones esperadas.
- [x] 2.2 Implementar `AppModule`, `HealthController`, `configureApp` (prefijo `/api`) y `main.ts` (puerto por `PORT`). Verificación: los tests de 2.1 pasan y `pnpm --filter @diario/api start` responde 200 en `/api/health`.

## 3. Errores, límites de cuerpo y tipo de contenido (TDD)

- [x] 3.1 Escribir los tests de contrato de `413` (>100 kB), cuerpo en el límite sin 413, `415` (`text/plain`), `500` sin traza ni mensaje original, y verlos fallar. Verificación: fallan por las razones esperadas.
- [x] 3.2 Implementar el filtro global que produce el esquema `Error` (`404`, `413`, `415`, `500`) y el límite de 100 kB, y registrarlo en `configureApp`. Verificación: los tests de 3.1 pasan y ninguna respuesta incluye `stack`.
- [x] 3.3 Implementar la exigencia de `Content-Type: application/json` en peticiones con cuerpo. Verificación: el test de `415` pasa y un `POST` JSON correcto no se rechaza.

## 4. Límites de capas

- [x] 4.1 Escribir un test que lance ESLint sobre ejemplos de `domain/` y `application/` con imports de `@nestjs/common` y `@prisma/client` y espere errores, y verlo fallar. Verificación: falla antes de añadir la regla.
- [x] 4.2 Añadir la regla `no-restricted-imports` en `eslint.config.mts` para `apps/api/src/{domain,application}/**`. Verificación: el test de 4.1 pasa y `pnpm eslint .` sigue limpio sobre el código real.

## 5. Comando de test raíz y documentación

- [x] 5.1 Sustituir el script `test` raíz por `pnpm -r --if-present test`. Verificación: `pnpm test` ejecuta la suite de `apps/api`, falla si un test falla (probado rompiendo uno temporalmente) y el hook `pre-commit` lo ejecuta correctamente.
- [x] 5.2 Actualizar `CLAUDE.md` (estado del proyecto y comandos de build, test y arranque de `apps/api`). Verificación: los comandos documentados se ejecutan tal cual; `pnpm prettier --check .` pasa.

## Workflow follow-up

- Archivar el change tras la revisión; el archivo aplica la eliminación del requisito en `monorepo-structure` y crea el spec `api-skeleton`.
