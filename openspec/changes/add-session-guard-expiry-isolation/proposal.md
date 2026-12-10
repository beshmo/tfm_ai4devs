# Proposal

## Why

E1-1.4 dejó el login, el logout y `GET /api/auth/me`, pero cada ruta decide por sí misma si exige sesión (hoy solo `logout` y `me` lo comprueban) y nada prueba que la sesión caduque a los 30 minutos de inactividad. Antes de que lleguen las historias con datos (entradas, tareas, objetivos, informe) hace falta fijar las dos reglas que todas heredan: "toda operación exige sesión" (RF-2) y "solo se ven y se modifican los registros propios" (RF-3, OWASP A01). El ticket **E1-1.5 · Sesión obligatoria, caducidad y aislamiento** lo entrega, cubriendo el lado servidor del criterio 5 y los criterios 6 y 7 de la historia E1-1.

## What Changes

- `SessionGuard` global (registrado como guard de aplicación) que exige sesión en **todas** las rutas de `/api` salvo las marcadas como públicas: `POST /api/auth/login` y `GET /api/health`. Sin sesión válida (sin cookie, cookie desconocida, manipulada o caducada) responde `401` con `code` `UNAUTHENTICATED` y el esquema `Error`, sin datos. Las rutas públicas se marcan con un decorador explícito `@Public()`; proteger es el comportamiento por defecto.
- Identidad tomada **solo** de la sesión: un decorador de parámetro `@CurrentUserId()` entrega el `userId` de `req.session` a los controladores; ninguna ruta lo lee del cuerpo, la ruta, la consulta ni las cabeceras. `logout` y `me` pasan a usarlo y dejan de comprobar la sesión a mano.
- Caducidad por inactividad: se mantiene la configuración ya montada en E1-1.4 (`rolling: true`, `cookie.maxAge` de 30 minutos, que `connect-pg-simple` traslada a la columna `expire`) y se prueba con el reloj controlado: una petición antes de los 30 minutos reinicia el conteo y la primera petición después de más de 30 minutos sin actividad responde `401`. Se prueba tanto con el almacén en memoria (contrato) como con `connect-pg-simple` sobre PostgreSQL real (integración).
- Test de contrato de cobertura de rutas (criterio 6): obtiene la lista de rutas del enrutador de Express ya inicializado (no escrita a mano) y exige `401 UNAUTHENTICATED` sin sesión en cada una salvo la lista cerrada de públicas. Una ruta nueva sin protección, o una ruta marcada pública que no está en la lista, hace fallar el test. Cada historia posterior queda cubierta automáticamente al registrar sus rutas.
- Arnés del test de aislamiento (criterio 7): test de integración con las dos usuarias del _seed_ (`demo` y `demo2`), cada una con su propia sesión, y utilidades para que cada historia posterior añada sus casos (ver sin ver lo ajeno, modificar o eliminar lo ajeno responde `404` sin alterarlo, D-8). En este ticket cubre lo que ya existe: la identidad de cada sesión, que un `userId` ajeno en la consulta, el cuerpo o una cabecera no cambia la identidad, y que cerrar la sesión de una no afecta a la otra.
- Documentación: `CLAUDE.md` explica `@Public()`, `@CurrentUserId()` y cómo ampliar el arnés de aislamiento.

Fuera de alcance: la reacción de la interfaz al `401` por caducidad y la pantalla de acceso (E1-1.7); los recursos de datos y sus casos de aislamiento concretos (cada historia posterior); cambios en `openapi.yaml` (el contrato ya describe este comportamiento); cambios en el límite de intentos de login.

## Capabilities

### New Capabilities

<!-- Ninguna: la sesión obligatoria, la caducidad y el aislamiento amplían la capacidad session-auth, que E1-1.4 creó anunciando que E1-1.5 la extendería. -->

### Modified Capabilities

- `session-auth`: se añaden los requisitos de sesión obligatoria en todo `/api` salvo las rutas públicas, caducidad por inactividad de 30 minutos renovada en cada petición, identidad tomada solo de la sesión, test de cobertura de rutas derivado del enrutador y arnés de aislamiento entre las dos usuarias del _seed_.

## Impact

- Código en `apps/api/src/interface/` (guard, decoradores `@Public()` y `@CurrentUserId()`, registro del guard global en `AppModule`, `AuthController` y `HealthController` anotados). `domain/` y `application/` no cambian ni ganan dependencias de Nest o Prisma.
- Tests: contrato (`test/*.e2e-spec.ts`, sin Docker) para el guard, la cobertura de rutas y la caducidad con almacén en memoria; integración (`test/integration/*.int-spec.ts`, PostgreSQL real) para la caducidad con `connect-pg-simple` y el arnés de aislamiento. `make test` no ejecuta la integración; se valida con `make test-integration`.
- Sin dependencias nuevas, sin migraciones, sin cambios en `openapi.yaml`, `Dockerfile`, `docker compose` ni `Makefile`.
- Desbloquea las historias con datos, que heredan el guard y amplían el arnés de aislamiento.
