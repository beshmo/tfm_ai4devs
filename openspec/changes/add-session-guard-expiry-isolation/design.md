# Design

## Context

Estado actual (E1-1.1 a E1-1.4 y E1-1.6 aplicados):

- `configureSession(app)` (`apps/api/src/interface/session/configure-session.ts`) ya monta `express-session` con `rolling: true`, `saveUninitialized: false`, `resave: false`, `unset: "destroy"` y `cookie.maxAge = SESSION_IDLE_TIMEOUT_MS` (30 minutos), sobre el almacén inyectado por el token `SESSION_STORE`: `PostgresSessionStore` (`connect-pg-simple` 10 sobre la tabla `session`) en ejecución real y `MemoryStore` en los tests de contrato (`test/helpers.ts`, `createTestApp`). La sesión guarda solo `{ userId }`.
- No hay guard global: `AuthController.logout` y `AuthController.me` comprueban `req.session.userId` a mano y lanzan `UnauthenticatedError`, que `mapApplicationError` traduce a `401 UNAUTHENTICATED`. `HealthController` no comprueba nada.
- El orden de una petición es: middleware de Express (`requireJsonContentType`, body parser con límite de 100 kB, `express-session`) → guards de Nest → pipes (validación zod) → controlador. Los errores de todos esos pasos los convierte `AllExceptionsFilter` en el esquema `Error`.
- NestJS 11 sobre Express 5.2: las rutas de los controladores se registran en `app.router.stack` de la instancia de Express como capas con `route.path` y `route.methods`.
- Jest tiene tres proyectos: `unit` y `contract` (los ejecuta `pnpm test` / `make test`, sin Docker) e `integration` (`*.int-spec.ts`, PostgreSQL real en una base `diario_test_*` desechable, `make test-integration`). El test de integración de sesión de E1-1.4 ya arranca la app completa con `AppModule` y siembra con `runSeed(prisma, { demoPassword, demo2Password })`.
- Comprobado en el código instalado de `connect-pg-simple` 10 y `express-session` 1.19: ambos calculan la caducidad con el reloj de Node (`Date.now()`), no con el de PostgreSQL. `express-session` fija `cookie.expires = Date.now() + maxAge` en cada petición con `rolling`; `connect-pg-simple` guarda `expire = to_timestamp(ceil(cookie.expires / 1000))` y lee con `WHERE sid = $1 AND expire >= to_timestamp($2)`, donde `$2 = ceil(Date.now() / 1000)`; `MemoryStore` descarta la sesión si `cookie.expires <= Date.now()`. Esto decide la estrategia de reloj (decisión 4).

Motivación y alcance: `proposal.md`. Comportamiento exigido: `specs/session-auth/spec.md`.

## Goals / Non-Goals

**Goals:**

- Que proteger sea el comportamiento por defecto: una ruta nueva queda protegida sin hacer nada y declarar una ruta pública es explícito y queda vigilado por un test.
- Probar la caducidad de 30 minutos y su renovación sin esperar, con la configuración real (no con un `maxAge` reducido para tests), en los dos almacenes.
- Dejar a las historias posteriores dos piezas reutilizables: la comprobación de rutas (automática, sin tocarla) y el arnés de aislamiento (añadiendo un fichero de casos).

**Non-Goals:**

- Comprobar en el guard que la usuaria de la sesión sigue existiendo: no hay borrado de usuarias en el MVP; `me` ya lo trata (destruye la sesión y responde `401`).
- Cambiar la configuración de `express-session` o del almacén, el límite de intentos de login o `openapi.yaml`.
- Casos de aislamiento de entradas, tareas, objetivos, competencias e informe (llegan con sus historias).

## Decisions

### 1. `SessionGuard` como guard global de Nest con `@Public()`

`SessionGuard` (en `apps/api/src/interface/session/`) implementa `CanActivate`: lee con `Reflector.getAllAndOverride` la marca `IS_PUBLIC` del manejador y de su controlador; si es pública, deja pasar; si no, exige `req.session?.userId` (cadena no vacía) y, si falta, lanza `UnauthenticatedError` (de `application/auth/errors`), que el filtro existente ya traduce a `401 UNAUTHENTICATED`. Se registra en `AppModule` como `{ provide: APP_GUARD, useClass: SessionGuard }`, de modo que lo heredan `main.ts`, `createTestApp` y las apps de integración sin tocar `configureApp`. El decorador `@Public()` es `SetMetadata(IS_PUBLIC, true)` y se aplica solo a `AuthController.login` y a `HealthController`.

Alternativas descartadas:

- **Lista de rutas públicas dentro del guard** (comparar `req.path`): duplica rutas como cadenas, se rompe al cambiar el prefijo y no se ve en el controlador.
- **Middleware de Express sobre `/api`**: protegería también las rutas no registradas, pero tendría que conocer las públicas por ruta textual y quedaría fuera del modelo de Nest que pide el ticket (`SessionGuard`).
- **`app.useGlobalGuards(new SessionGuard(...))` en `configureApp`**: obliga a construir `Reflector` a mano; `APP_GUARD` lo inyecta Nest.

Consecuencia: el guard solo actúa sobre rutas registradas; una ruta inexistente responde `404 NOT_FOUND` sin datos, con o sin sesión. Los rechazos de transporte que ocurren en middleware antes del guard (`413`, `415`, `400` por JSON mal formado) tampoco devuelven datos. Ver "Decisiones confirmadas por la propietaria".

### 2. `userId` solo desde la sesión: `@CurrentUserId()`

Decorador de parámetro (`createParamDecorator`) que devuelve `req.session.userId` y, por defensa en profundidad, lanza `UnauthenticatedError` si no existe (cubre una ruta pública que lo use por error). Es la única vía documentada para que un controlador conozca la usuaria; los casos de uso siguen recibiendo `userId` como argumento explícito del comando, como ya hace `GetCurrentUser` (arquitectura §5.7: "todos los métodos de los puertos lo exigen"). `logout` y `me` dejan sus comprobaciones manuales y usan el decorador; `me` conserva el tratamiento de usuaria inexistente.

No se añade una regla de lint para prohibir `userId` en DTOs: los esquemas zod ya rechazan propiedades desconocidas (`additionalProperties: false`) y el arnés de aislamiento lo comprueba por comportamiento.

### 3. Caducidad: la configuración existente, sin cambios

Se mantiene `rolling: true` + `cookie.maxAge` de 30 minutos (arquitectura §5.7, modelo de datos §3.10). Con `rolling`, cada respuesta a una petición con sesión vuelve a fijar la cookie y llama a `store.touch`, que en `connect-pg-simple` actualiza `expire`; el servidor rechaza la sesión cuando `expire` ha pasado aunque el cliente siga enviando la cookie (los tests la envían a mano, ignorando `Expires`, para probar justo eso). No se configura `ttl` en `connect-pg-simple`: solo se usa cuando la cookie no tiene `expires`, y aquí siempre la tiene.

Matiz de `express-session` 1.19: la renovación en el servidor (`store.touch`, que restablece `cookie.maxAge`) ocurre aunque `rolling` sea `false`; `rolling` solo decide si la respuesta vuelve a enviar la cookie con un `Expires` nuevo. Por eso `rolling: false` solo hace fallar la aserción del `Expires` de la cookie y no las de caducidad en el servidor.

Alternativas descartadas: un campo `lastSeenAt` propio en la sesión comprobado por el guard (duplica lo que la librería ya hace y añade escrituras); TTL solo en el almacén sin `maxAge` (la cookie sería de sesión de navegador y su caducidad no se vería en el cliente).

La ADR-0002 (A04) pide que la caducidad sea "regla con test"; aquí la regla vive en la configuración de la interfaz (la librería es dueña del reloj de la sesión) y la prueban tests de contrato e integración, tal como fija arquitectura §5.7. No hay código nuevo en `domain/` ni en `application/`.

### 4. Reloj controlado en los tests: solo `Date` falso

Como toda la cadena de caducidad usa el reloj de Node (ver Contexto), basta con falsear `Date` en el proceso de Jest: `jest.useFakeTimers({ now, doNotFake: [todo salvo "Date"] })` y avanzar con `jest.setSystemTime(...)`. Los temporizadores (`setTimeout`, `setImmediate`, `nextTick`, `queueMicrotask`, `hrtime`, `performance`) siguen reales, para no bloquear supertest, `pg` ni el `MemoryStore` (que usa `setImmediate`). PostgreSQL no necesita reloj falso: `connect-pg-simple` le pasa el instante calculado en Node como parámetro (`to_timestamp($n)`) tanto al escribir `expire` como al compararlo, y nunca usa `NOW()` en esas consultas.

- Los márgenes evitan el límite exacto (en el que `MemoryStore` y `connect-pg-simple` difieren en un redondeo de hasta 1 s): "antes" es 29 min, "después" es 30 min + 1 s.
- Si una versión futura de `connect-pg-simple` pasara a usar el reloj de la base, el test de integración de caducidad fallaría (la sesión seguiría viva tras el salto), avisando del cambio en lugar de ocultarlo.
- Alternativas descartadas: un `maxAge` reducido solo en tests (no probaría los 30 minutos reales de la configuración); envejecer a mano la fila (`UPDATE session SET expire = ...`), que no prueba la renovación; inyectar el puerto `Clock` en `express-session`, que no admite reloj propio.

### 5. Test de cobertura de rutas derivado del enrutador (criterio 6)

Una utilidad de test (`apps/api/test/support/registered-routes.ts`) lee `app.getHttpAdapter().getInstance().router.stack`, se queda con las capas que tienen `route` y devuelve pares `{ method, path }` con todos los verbos marcados en la ruta (`OPTIONS`, `SEARCH`…; un `@All()` aparece con todos los verbos y un `_all` de enrutador se expande como mínimo a `GET` y `POST`). Una segunda función (`findRoutesAnsweringWithoutSession`) llama a cada ruta sin cookie, sustituyendo los parámetros (`:name`, `*name`) por un valor de relleno y enviando `Content-Type: application/json` con `{}` en `POST`/`PUT`/`PATCH` para que el middleware de JSON no se adelante al guard; devuelve las rutas cuya respuesta no es exactamente `401` con `code` `UNAUTHENTICATED` y sin `Set-Cookie` de sesión (`HEAD` solo compara el estado; `CONNECT` se omite porque Node no lo entrega a Express). Una tercera función (`listUnknownMiddleware`) devuelve las capas del enrutador sin `route` que no están en una lista cerrada de middleware conocido (`requireJsonContentType`, `jsonParser`, `urlencodedParser`, `session` y los manejadores anónimos de Nest para el hook de respuesta, el 404 y los errores). Cada capa se acepta por nombre y por origen (identidad con la función de la app para `requireJsonContentType`; fragmento de código de `body-parser` y de `express-session` para las demás con nombre), y las tres anónimas de Nest se distinguen por un fragmento propio y por su aridad y se admite una sola de cada, así que una capa anónima extra es desconocida (el middleware registrado por un módulo ya sale como capa `handler`). Se hace porque un `app.use()` responde antes del guard; el test de contrato exige que la lista salga vacía y añadir middleware legítimo obliga a ampliarla de forma consciente.

El test de contrato (`test/session-guard.e2e-spec.ts`) exige que (a) la lista de rutas incluya `POST /api/auth/logout` y `GET /api/auth/me` (la extracción no está vacía ni rota), y (b) el conjunto de rutas que responden sin sesión sea exactamente `{ POST /api/auth/login, GET /api/health }`. La detección es por comportamiento, no por leer `@Public()`: también atrapa una ruta registrada fuera de Nest. `login` sin cuerpo válido responde `400` y no cuenta como intento fallido (spec de E1-1.4), así que el recorrido no altera el limitador. Un meta-test monta la app con un controlador de prueba adicional marcado `@Public()` por error y comprueba que la utilidad lo señala.

### 6. Arnés de aislamiento (criterio 7), en el proyecto `integration`

Necesita las dos usuarias del _seed_, sesiones reales en `connect-pg-simple` y, en las historias siguientes, registros en PostgreSQL: por eso es de integración (`*.int-spec.ts`) y **`make test` / `pnpm test` no lo ejecutan**; se valida con `make test-integration` (arranca `postgres`).

- `apps/api/test/integration/support/integration-app.ts`: `createIntegrationApp()` arranca `AppModule` contra `TEST_DATABASE_URL` con un `SESSION_SECRET` aleatorio y `SESSION_COOKIE_SECURE=false` (lo que hoy hace a mano `auth-session.int-spec.ts`, que pasa a usarlo).
- `apps/api/test/integration/support/isolation.ts`: `createIsolationContext()` resetea la base, siembra con `runSeed`, inicia sesión con `demo` y con `demo2` y devuelve `{ app, as: { demo, demo2 }, ids: SEED_USERS }`, donde cada `as.<usuaria>` lanza peticiones con su cookie. Ofrece ayudas para los casos futuros: `expectNotFound(res)` (`404 NOT_FOUND`, D-8) y `expectUnchanged(read, act, { expectedReadStatus?, expectForeignNotFound? })` (lee el estado como la propietaria, que debe responder 200 salvo que se indique otro estado; ejecuta la acción ajena, cuya respuesta no puede ser 2xx y, con `expectForeignNotFound`, debe ser `404 NOT_FOUND`; y vuelve a leer sin cambios, de modo que no puede pasar en vacío).
- Casos en `apps/api/test/integration/isolation/<recurso>.int-spec.ts`, un fichero por recurso para que las historias no se pisen. Este ticket crea `identity.int-spec.ts` (identidad por sesión, `userId` ajeno en consulta y cabecera, logout de una sin afectar a la otra).

**Credenciales.** El arnés obtiene las contraseñas con `readSeedConfig(process.env)` (`SEED_USER1_PASSWORD`, `SEED_USER2_PASSWORD`) cuando ambas están definidas; si no lo está ninguna, genera dos aleatorias por ejecución (`randomBytes`) y siembra con ellas la base desechable; si solo hay una, falla con el mensaje de `readSeedConfig`, que nombra la variable sin mostrar valores. Nunca hay un literal en el código ni se registran. Justificación: la base de test la siembra el propio arnés, así que solo hace falta que _seed_ y login usen la misma contraseña; con las variables definidas se ejercitan las credenciales configuradas (DoD de E1-1.3) sin que `make test-integration` dependa de secretos.

### 7. Estrategia de pruebas (TDD)

| Qué                                                                   | Proyecto      | Dónde                                             |
| --------------------------------------------------------------------- | ------------- | ------------------------------------------------- |
| `SessionGuard` y `@CurrentUserId()` con contexto falso                | `unit`        | `src/interface/session/*.spec.ts`                 |
| Extracción de rutas del enrutador (incluido `_all` y parámetros)      | `unit`        | `test/support/registered-routes.spec.ts`          |
| `401` en todas las rutas no públicas, públicas exactas, meta-test     | `contract`    | `test/session-guard.e2e-spec.ts`                  |
| Cookie desconocida, manipulada, sesión cerrada, `401` antes que `400` | `contract`    | `test/session-guard.e2e-spec.ts`                  |
| Caducidad y renovación con `MemoryStore` y `Date` falso               | `contract`    | `test/session-expiry.e2e-spec.ts`                 |
| Caducidad, renovación persistida (`expire`) con `connect-pg-simple`   | `integration` | `test/integration/session-expiry.int-spec.ts`     |
| Aislamiento: identidad, `userId` ajeno, logout independiente          | `integration` | `test/integration/isolation/identity.int-spec.ts` |

## Risks / Trade-offs

- [Una ruta registrada fuera de Nest o marcada `@Public()` por descuido] → el test de cobertura detecta cualquier ruta que responda sin sesión y exige el conjunto exacto de públicas.
- [La extracción depende de la forma interna de `router.stack` de Express 5] → la aserción (a) de la decisión 5 hace fallar el test si la extracción devuelve vacío o pierde rutas conocidas; tarea de verificación contra la versión instalada.
- [Falsear `Date` puede afectar a otras librerías del proceso de test] → solo se falsea `Date`, se restaura en `afterEach` (`jest.useRealTimers()`) y los tests de caducidad viven en ficheros propios.
- [Diferencia de redondeo de hasta 1 s entre almacenes en el límite exacto de 30 minutos] → márgenes de 1 s en los tests; la spec habla de "más de 30 minutos".
- [`GET /api/health` con una cookie válida también renueva la sesión] → aceptado: la SPA no llama a `health` y las sondas de Kubernetes no envían cookie.
- [Rutas inexistentes responden `404` y no `401` sin sesión] → no devuelven datos y la superficie de la API ya es pública en `openapi.yaml`; confirmado por la propietaria (ver "Decisiones confirmadas por la propietaria", abajo).
- [Las sesiones caducadas siguen en la tabla hasta la purga de `connect-pg-simple`] → no se aceptan (filtro por `expire`) y la purga periódica de la librería las elimina.

## Migration Plan

Sin migraciones ni cambios de configuración. Las sesiones vivas al desplegar siguen siendo válidas con las mismas reglas. Vuelta atrás: revertir el commit (el guard es aditivo; `logout` y `me` recuperarían sus comprobaciones manuales con el revert).

## Decisiones confirmadas por la propietaria

Confirmadas el 2026-12-10 con los valores por defecto de este diseño:

1. **Rutas no registradas sin sesión**: responden `404 NOT_FOUND` (sin datos), no `401`. El criterio 6 ("cualquier petición sin sesión recibe `401`") se lee como "toda operación existente".
2. **Rechazos de transporte antes del guard**: sin sesión, un cuerpo de más de 100 kB, un `Content-Type` no JSON o un JSON mal formado pueden responder `413`, `415` y `400` (sin datos) antes que el `401` del guard, porque esos filtros van antes que la sesión.
3. **Credenciales del arnés**: si `SEED_USER1_PASSWORD` y `SEED_USER2_PASSWORD` no están en el entorno del proceso de Jest, el arnés genera contraseñas aleatorias para la base desechable en lugar de fallar (Jest no carga el `.env` raíz para estas variables); si solo hay una, falla nombrando la que falta.
