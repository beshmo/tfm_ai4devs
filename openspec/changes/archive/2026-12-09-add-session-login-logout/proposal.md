# Proposal

## Why

Las usuarias de prueba ya existen (`demo` y `demo2`, E1-1.3), pero la API no sabe autenticar a nadie: no hay login, ni sesión, ni logout. Sin eso no se puede construir la sesión obligatoria y el aislamiento (E1-1.5), ni la pantalla de acceso (E1-1.7), y ninguna operación del producto puede atribuirse a una usuaria. El ticket **E1-1.4 · Iniciar y cerrar sesión en la API** lo entrega, cubriendo el lado servidor de los criterios 2 (contraseña incorrecta) y 4 (cerrar sesión) de la historia E1-1, con los controles OWASP A02, A07 y A09.

## What Changes

- `POST /api/auth/login`, `POST /api/auth/logout` y `GET /api/auth/me`, tal como los fija `docs/api/openapi.yaml` (`login`, `logout`, `getCurrentUser`): `200` con `User` (`{ username }`), `204` al salir y `401`/`429` con el esquema `Error`.
- Casos de uso `Login`, `Logout` y `GetCurrentUser` en `application/`, con los puertos `UserRepository` y `PasswordHasher` (dominio), y `Clock`, `LoginAttemptStore`, `AuthEventLog` y `SessionHandle` (aplicación). Adaptadores en `infrastructure/`: `PrismaUserRepository`, `Argon2PasswordHasher` (Argon2id, compatible con el hash del _seed_), reloj del sistema y almacén de intentos en memoria. Nada de `@nestjs/*` ni `@prisma/client` en `domain/` ni `application/`.
- Sesión con `express-session` + `connect-pg-simple` sobre la tabla `session` existente (sin crear otra; `createTableIfMissing: false`, DM-8). Cookie `sid` con `HttpOnly`, `SameSite=Strict`, `Path=/api` y `Secure` por defecto (desactivable solo por configuración explícita para `docker compose` en `http://localhost`). La sesión guarda solo `{ userId }`. El identificador de sesión se regenera al entrar (A07).
- Mismo `401 INVALID_CREDENTIALS` para usuario inexistente y contraseña incorrecta, con verificación Argon2id también cuando el usuario no existe para no delatarlo por el tiempo de respuesta.
- Límite de intentos (decisión de la propietaria): tras **3 fallos seguidos**, el siguiente intento responde `429 RATE_LIMITED` con `Retry-After`; el bloqueo dura **15 minutos**; un login correcto reinicia el conteo y los fallos sueltos no caducan con el tiempo. El conteo es **por `username`** (sin espacios iniciales o finales y en minúsculas), sin tener en cuenta la IP, y los usuarios inexistentes cuentan igual. El tiempo sale de un puerto `Clock` inyectable para probar los 15 minutos sin esperar. Limitador propio en lugar de `@nestjs/throttler`: `docs/arquitectura.md` §5.1 y §5.7 se actualizan.
- Registro de los fallos de autenticación y de los bloqueos (A09), sin contraseñas, hashes ni identificadores de sesión.
- Validación estricta del cuerpo de `login` con esquemas zod (`LoginRequest`: `additionalProperties: false`, longitudes de `openapi.yaml`) → `400 VALIDATION_FAILED`. Los esquemas viven en `apps/api/src/interface/auth/` en este ticket; moverlos a `packages/shared` queda como seguimiento (ver `design.md`, decisión 7). Errores de aplicación traducidos a HTTP por la capa de interfaz con los códigos estables de `openapi.yaml`.
- Configuración: `SESSION_SECRET` (obligatoria, la API no arranca sin ella) y `SESSION_COOKIE_SECURE` en `.env.example`, vacías; el servicio `api` de `docker compose` las recibe. `CLAUDE.md` se actualiza.

Fuera de alcance (E1-1.5): `SessionGuard` global sobre todo `/api`, pruebas de caducidad por inactividad de 30 minutos y su renovación, el test que recorre todas las rutas exigiendo `401` y el arnés de aislamiento entre usuarias. Aquí solo `logout` y `me` comprueban la sesión por sí mismos. Fuera de alcance (E1-1.7): pantalla de acceso, `AuthGate` y marco de pestañas. Tampoco hay registro de cuentas ni recuperación de contraseña (RF-1).

## Capabilities

### New Capabilities

- `session-auth`: inicio y cierre de sesión con las cuentas semilla, consulta de la sesión actual, cookie de sesión y su almacenamiento, respuesta genérica ante credenciales inválidas, límite de intentos de login y registro de fallos de autenticación. E1-1.5 la ampliará con la sesión obligatoria y la caducidad por inactividad.

### Modified Capabilities

<!-- Ninguna: access-persistence ya define la tabla `session` con la forma que espera connect-pg-simple y no cambia; seed-data no cambia (el login verifica sus hashes tal cual); api-skeleton conserva su esquema de error, al que solo se añaden nuevas traducciones dentro de los códigos ya enumerados. -->

## Impact

- Código nuevo en `apps/api/src/{domain,application,infrastructure,interface}` (módulo `AuthModule`), cambios en `configure-app.ts` (middleware de sesión, `trust proxy`) y en el filtro de errores (traducción de errores de aplicación, cabecera `Retry-After`, `details` de validación).
- Dependencias nuevas de `apps/api`: `express-session`, `connect-pg-simple`, `pg` pasa de `devDependencies` a `dependencies`, y sus tipos (`@types/express-session`, `@types/connect-pg-simple`). Para la validación (D-6), `zod` como dependencia de `apps/api`. `packages/shared` no cambia. `pnpm-lock.yaml`.
- Tests: unitarios de los casos de uso con dobles en memoria, contrato con supertest (sin Docker, con almacén de sesión en memoria) e integración contra PostgreSQL real (`*.int-spec.ts`) para `PrismaUserRepository`, `Argon2PasswordHasher` y el almacén `connect-pg-simple`.
- Configuración, despliegue y documentación: `.env.example`, `deploy/compose/docker-compose.yml` (servicio `api`), `CLAUDE.md`, `docs/arquitectura.md` (§5.1 y §5.7). Sin migraciones nuevas: la tabla `session` de `add_auth` ya es compatible.
- Contrato: coincide con `openapi.yaml`; no se prevé cambiarlo (ver incoherencias anotadas en `design.md`).
- Desbloquea E1-1.5 y E1-1.7.
