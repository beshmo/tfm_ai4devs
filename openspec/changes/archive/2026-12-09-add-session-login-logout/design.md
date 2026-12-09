# Design

## Context

Estado actual (E1-1.1, E1-1.2, E1-1.3 y E1-1.6 aplicados):

- `apps/api` es un esqueleto NestJS 11 (CommonJS): `GET /api/health`, `configureApp()` (prefijo `/api`, middleware de `Content-Type` JSON, límite de 100 kB, `AllExceptionsFilter`) compartido por `main.ts` y por el helper de contrato `test/helpers.ts`. `domain/`, `application/` e `infrastructure/` están vacías; ESLint prohíbe `@nestjs/*` y `@prisma/client` en `domain/` y `application/`.
- El filtro de errores traduce `HttpException` por estado (`401 → UNAUTHENTICATED`, `429 → RATE_LIMITED`…), sin `details` ni cabeceras extra; `ErrorCode` ya enumera `INVALID_CREDENTIALS` y `RATE_LIMITED`.
- La migración `add_auth` crea `session` con `sid varchar` PK (`session_pkey`), `sess json NOT NULL`, `expire timestamp(6) NOT NULL` e índice `IDX_session_expire`: es exactamente la forma de la tabla que espera `connect-pg-simple`, así que se reutiliza tal cual (DM-8, sin migración nueva).
- El _seed_ guarda hashes con `argon2.hash(..., { type: argon2id })` y parámetros por defecto de `argon2`; el adaptador debe verificar esos mismos hashes.
- `pnpm test` (y el _hook_ `pre-commit`) ejecuta solo `unit` y `contract`, **sin Docker**: los tests de contrato no pueden depender de PostgreSQL. La integración (`*.int-spec.ts`) usa una base `diario_test_*` desechable.
- `packages/shared` es fuente TypeScript ESM sin paso de build; `apps/api` no lo consume todavía, y el diseño de `scaffold-web-skeleton` dejó para "la primera historia que lo necesite" decidir cómo hacerlo desde una API CommonJS. Este change no lo resuelve (decisión 7).
- En `docker compose` la API no publica puerto; nginx la sirve en `http://localhost:8080/api` (HTTP, `X-Forwarded-Proto: http`), y la imagen fija `NODE_ENV=production`.

Motivación y alcance: `proposal.md`. Comportamiento exigido: `specs/session-auth/spec.md`.

## Goals / Non-Goals

**Goals:**

- Casos de uso de acceso testables sin Nest, sin base de datos y sin esperar al reloj real.
- Una configuración de sesión única, inyectable, que E1-1.5 pueda reutilizar para el guard global y la caducidad sin rehacerla.
- Tests de contrato del flujo completo que sigan corriendo sin Docker.

**Non-Goals:**

- `SessionGuard` global, prueba de caducidad a los 30 minutos y de su renovación, test de `401` sobre todas las rutas y arnés de aislamiento (E1-1.5).
- Persistir el conteo de intentos en base de datos o compartirlo entre réplicas (una sola réplica de `api`, arquitectura §8.2).
- Cambiar `openapi.yaml`: el contrato actual se cumple tal cual.

## Decisions

### 1. Capas, puertos y cableado

| Capa                             | Piezas                                                                                                                                                                                                                                                                              |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain/user`                    | Entidad `User` (`id`, `username`, `passwordHash`); puertos `UserRepository` (`findByUsername`, `findById`, ambos `→ User \| null`) y `PasswordHasher` (`verify(password, hash \| null) → Promise<boolean>`)                                                                         |
| `application/shared`             | Puerto `Clock` (`now(): Date`)                                                                                                                                                                                                                                                      |
| `application/auth`               | Casos de uso `Login`, `Logout`, `GetCurrentUser`; `LoginAttemptLimiter` (regla de los 3 fallos y 15 minutos); puertos `LoginAttemptStore`, `AuthEventLog` y `SessionHandle`; errores `InvalidCredentialsError`, `LoginRateLimitedError(retryAfterSeconds)` y `UnauthenticatedError` |
| `infrastructure/persistence`     | `PrismaService`, `PrismaUserRepository`                                                                                                                                                                                                                                             |
| `infrastructure/auth`            | `Argon2PasswordHasher`, `SystemClock`, `InMemoryLoginAttemptStore`, `LoggerAuthEventLog` (sobre `Logger` de Nest), fábrica del almacén `connect-pg-simple`                                                                                                                          |
| `interface/auth`                 | `AuthController` (`login`, `logout`, `me`), `ExpressSessionHandle` (adapta `req.session`), validación de `LoginRequest`, traducción de errores de aplicación a HTTP                                                                                                                 |
| `interface/session` (o `config`) | `readSessionConfig(env)` (pura) y `configureSession(app)`, que monta el middleware `express-session`                                                                                                                                                                                |

`configureSession(app)` se monta aparte de `configureApp` y es obligatorio después de él: lo llaman `main.ts` y `createTestApp`; sin él `req.session` no existe y las rutas de auth fallan con `500`. `LoginAttemptStore` es un puerto **síncrono** (`get`, `put`, `delete`), lo que permite comprobar y registrar el intento sin `await` (decisión 6), y `LoginAttemptLimiter` expone `release(key)` para devolver un intento admitido cuando ocurre un error interno (sin veredicto, no cuenta como fallo).

Cableado como dice arquitectura §5.1: `AuthModule` declara tokens (`USER_REPOSITORY`, `PASSWORD_HASHER`, `CLOCK`, `LOGIN_ATTEMPT_STORE`, `AUTH_EVENT_LOG`, `SESSION_STORE`, `SESSION_CONFIG`) con `useClass`/`useFactory`, y construye los casos de uso con `useFactory`, sin decoradores de Nest en ellos. Los tests de contrato sustituyen proveedores con `overrideProvider`.

**`SessionHandle` como puerto.** `Login` recibe en su comando un `SessionHandle` con `establish(userId)` (regenera el identificador, guarda `userId` y persiste) y `Logout` uno con `destroy()`. Así la regeneración de sesión (A07) y "no se crea sesión si falla" son reglas probadas en los unitarios con un doble, y `express-session` queda en la interfaz. Alternativa: que el controlador regenere tras llamar al caso de uso; se descarta porque la regla de seguridad quedaría fuera de los tests sin Nest.

### 2. Flujo de `Login`

1. La interfaz valida el cuerpo (decisión 7); si falla, `400` y no se toca el limitador.
2. `LoginAttemptLimiter.check(key, now)`, con `key = loginAttemptKey(username)` (decisión 6): si la clave está bloqueada, `LoginRateLimitedError` con los segundos restantes (redondeo hacia arriba); se registra `auth.login.blocked` y **no se verifica la contraseña**.
3. `UserRepository.findByUsername(username)` (coincidencia exacta, como la restricción `UNIQUE`).
4. `PasswordHasher.verify(password, user?.passwordHash ?? null)`: siempre se ejecuta, también sin usuario (decisión 5).
5. Fallo: `limiter.recordFailure(key, now)` (el tercero fija el bloqueo hasta `now + 15 min`), `auth.login.failed` en el registro y `InvalidCredentialsError`.
6. Éxito: `limiter.reset(key)`, `session.establish(user.id)` y devuelve `{ username }`.

`Logout`: `session.destroy()`; la interfaz expira la cookie con los mismos atributos (`Path=/api`). `GetCurrentUser(userId)`: carga la usuaria por `id`; si no existe, `UnauthenticatedError` (y la interfaz destruye la sesión). `logout` y `me` sin `userId` en la sesión → `UnauthenticatedError` en el controlador (hasta que E1-1.5 lo generalice con `SessionGuard`).

### 3. Sesión: `express-session` + `connect-pg-simple`

Opciones: `name: "sid"`, `secret` de `SESSION_SECRET`, `resave: false`, `saveUninitialized: false` (las peticiones anónimas no crean filas ni cookies), `unset: "destroy"`, cookie `{ httpOnly: true, sameSite: "strict", path: "/api", secure }`. Almacén `connect-pg-simple` con un `pg.Pool` propio sobre `DATABASE_URL`, `tableName: "session"` y `createTableIfMissing: false` (DM-8); la purga de sesiones caducadas la hace la librería. El almacén se provee por el token `SESSION_STORE`, y `configureSession(app)` lo obtiene del contenedor (`app.get`): en contrato se sustituye por el `MemoryStore` de `express-session`, en integración y en producción es el de PostgreSQL. El `Pool` y el temporizador de purga se cierran en `onModuleDestroy` para que Jest y el apagado no queden colgados.

**`maxAge` y `rolling` (frontera con E1-1.5).** Se configuran ya `cookie.maxAge = 30 min` y `rolling: true`, los valores de arquitectura §5.7, por una razón técnica: sin `maxAge` la cookie sería de sesión de navegador y `connect-pg-simple` fijaría `expire` con su TTL por defecto (un día), dejando filas válidas mucho más de lo que permite RF-1. Fijarlos aquí evita una ventana insegura entre E1-1.4 y E1-1.5. **Queda para E1-1.5**: probar con reloj controlado que la primera petición tras 30 minutos de inactividad responde `401`, que una petición antes los reinicia, y decidir cómo controlar el reloj de la sesión (que `express-session` toma de `Date`). Este change no añade tests de caducidad. El valor vive en una constante (`SESSION_IDLE_TIMEOUT_MS`) que E1-1.5 reutiliza.

**Datos de la sesión.** Solo `userId` (modelo de datos §3.10); `username` se lee de la base en `me`. Se amplía `SessionData` de `express-session` por _declaration merging_ en la capa de interfaz.

### 4. Cookie `Secure` y proxy

- `SESSION_COOKIE_SECURE`: **por defecto `true`** (vacía o ausente ⇒ `Secure`); solo el valor literal `false` lo desactiva. Seguro por defecto (A05), y el valor `false` es una decisión explícita y visible.
- `docker compose` pasa `SESSION_COOKIE_SECURE: ${SESSION_COOKIE_SECURE:-false}` al servicio `api`, porque el revisor entra por `http://localhost:8080`: con `Secure`, `express-session` no envía la cookie si la petición no es HTTPS y el login quedaría roto. En Kubernetes (TLS en el Ingress, arquitectura §8.2) se deja sin definir ⇒ `Secure`.
- `app.set("trust proxy", 1)`: la API solo es alcanzable a través de un proxy (nginx en compose, Ingress en el clúster), y `express-session` necesita `X-Forwarded-Proto` para considerar segura la petición y emitir la cookie `Secure`. Efecto secundario: `req.ip` pasa a ser la IP del cliente que declara el proxy, y solo se usa como dato informativo en el registro de eventos (decisión 8). **No interviene en el límite de intentos**, cuya clave es el usuario (decisión 6).
- Alternativa descartada: ligar `Secure` a `NODE_ENV=production` (lo que sugiere `openapi.yaml`, "Secure in production"): la imagen fija `NODE_ENV=production` también en compose y rompería el login local por HTTP. El comportamiento en producción real coincide con el contrato.

### 5. Respuesta genérica y tiempo constante

`Argon2PasswordHasher.verify(password, null)` verifica contra un hash Argon2id ficticio, generado al arrancar con los mismos parámetros que el _seed_ (`Argon2PasswordHasher.init()`, que espera la fábrica asíncrona del proveedor: si falla, **falla el arranque**; si aun así `verify` se llamara sin `init()`, solo se guarda el hash ya generado, así que un fallo se reintenta en la siguiente llamada y nunca queda una promesa rechazada), y devuelve `false`. Así un usuario inexistente cuesta lo mismo que una contraseña incorrecta (sin enumeración por tiempo), y el caso de uso no conoce el detalle. Las dos ramas lanzan el mismo `InvalidCredentialsError`, que la interfaz traduce a `401 { code: "INVALID_CREDENTIALS", message: "Invalid username or password" }`. Los tests comprueban que la verificación se invoca en ambos casos (unitario) y que la respuesta HTTP es idéntica (contrato); **no** se asertan tiempos en CI (inestable).

### 6. Límite de intentos (propio, no `@nestjs/throttler`)

Arquitectura §5.1 y §5.7 nombran `@nestjs/throttler`, pero la regla decidida por la propietaria (3 fallos **seguidos**, solo cuentan los fallos, un éxito reinicia el conteo, bloqueo fijo de 15 minutos) no es una ventana de peticiones: `throttler` cuenta todas las peticiones por intervalo y no se reinicia con un éxito. Por eso la regla vive en `application/auth/LoginAttemptLimiter`, con `Clock` y `LoginAttemptStore` como puertos, y se prueba con dobles y reloj falso.

Reglas:

- Estado por clave: `{ failures, lockedUntil? }`.
- Fallo: `failures + 1`; al llegar a 3 se fija `lockedUntil = now + 15 min` (el tercer intento sigue respondiendo `401`; el siguiente, `429`).
- Intento con `now < lockedUntil`: `429`, `Retry-After = ceil((lockedUntil − now) / 1000)` (900 justo después del tercer fallo); no se verifica, no se cuenta y **no alarga** el bloqueo.
- `now ≥ lockedUntil`: la clave se olvida y el conteo empieza de cero.
- Éxito fuera de bloqueo: la clave se olvida.
- Los usuarios inexistentes cuentan igual que los existentes (si no, el `429` delataría qué usuarios existen).
- Intentos en vuelo: si `failures + enVuelo ≥ 3` sin un bloqueo real, el intento se rechaza cerrado en fallo con `429 RATE_LIMITED`, pero con `Retry-After: 1` y el motivo `in-flight` (el resultado de `check` distingue `locked` de `in-flight`); `Login` solo registra `auth.login.blocked` en el motivo `locked`. Así el doble envío con la contraseña correcta tras 2 fallos no anuncia un bloqueo de 900 s que no existe ni deja un evento falso.
- Concurrencia: la comprobación y el registro del intento en curso se hacen sin `await` intermedio, contando los intentos en vuelo, para que varias peticiones simultáneas no superen el límite.
- **Clave del conteo: el `username` normalizado** (decisión de la propietaria): `loginAttemptKey(username)` en `application/auth` devuelve `username.trim().toLowerCase()`. La dirección del cliente no forma parte de la clave: el mismo usuario desde dos IP distintas comparte el conteo, y dos usuarios distintos no se afectan entre sí. La normalización hace que `Demo`, `"  demo  "` (con espacios alrededor) y `DEMO` cuenten contra la misma clave que `demo`, para que no se pueda esquivar el límite variando mayúsculas o espacios; la búsqueda en `UserRepository` sigue siendo exacta (paso 3), así que esas variantes siempre fallan. Los usuarios inexistentes generan su propia clave y cuentan igual.
- **Los fallos sueltos no caducan** (decisión de la propietaria, cerrada): el conteo de una clave solo vuelve a 0 con un login correcto fuera de bloqueo o cuando termina un bloqueo. Dos fallos hoy y uno dentro de una semana, sin un login correcto entre medias, bloquean. No hay ventana de olvido; la única excepción es la expulsión por capacidad del almacén, descrita a continuación, que es una salvaguarda de memoria y no una regla de negocio.
- **Almacén: `InMemoryLoginAttemptStore` acotado.** Con la clave por `username`, un atacante puede crear claves nuevas enviando nombres aleatorios, así que el almacén tiene un máximo de claves (constante `MAX_TRACKED_KEYS = 50_000`; con claves de hasta 60 caracteres, del orden de 10–15 MB en el peor caso). Cuando se necesita sitio para una clave nueva y el almacén está lleno, se aplica en este orden:
  1. Se eliminan las entradas cuyo bloqueo ya terminó (`lockedUntil ≤ now`): están libres de todos modos.
  2. Si sigue lleno, se expulsa la entrada **sin bloqueo activo y sin intentos en vuelo** con el último fallo más antiguo (1 o 2 fallos acumulados).
  3. **Nunca se expulsa una entrada con bloqueo activo ni con intentos en vuelo.** Si todas las entradas están en ese caso, el almacén rechaza la clave nueva y el limitador trata el intento como bloqueado (**cierre en fallo**): `429` con `Retry-After` hasta que termine el bloqueo activo más próximo, sin verificar la contraseña.

  Justificación: un bloqueo activo de una usuaria real no se libera antes de tiempo, porque los bloqueos no se expulsan y caducan solos en 15 minutos; inundar el almacén no abre una vía de fuerza bruta. El paso 2 sí puede devolver a 0 el conteo de 1–2 fallos de una usuaria real, pero para lograrlo el atacante tiene que crear decenas de miles de claves nuevas entre cada pareja de intentos, cada una con una verificación Argon2id en el servidor, lo que reduce la fuerza bruta a unas pocas contraseñas por hora. El paso 3 convierte la saturación en una denegación de servicio, no en un acceso, y la denegación de servicio ya es un riesgo aceptado (ver _Risks_). La política es la misma para usuarios existentes e inexistentes (no se consulta la existencia), así que la expulsión no delata cuentas. La lógica de expulsión vive en el adaptador; el cierre en fallo ante el rechazo del almacén es una regla del limitador y se prueba con dobles.

  El almacén se pierde al reiniciar la API: aceptado para una réplica y dos cuentas. Alternativa: tabla en PostgreSQL; se descarta porque exige una migración que el modelo de datos no contempla y no aporta nada con una réplica.

### 7. Validación y traducción de errores

**Caracteres del `username` y la contraseña.** El esquema rechaza en `username` los caracteres de control (`\p{Cc}`, incluido NUL) y los _surrogates_ sueltos (`\p{Cs}`) con `400 VALIDATION_FAILED` sin devolver el valor: PostgreSQL no admite NUL en texto y un UTF-16 mal formado no se puede guardar ni registrar con seguridad. La contraseña acepta cualquier carácter salvo NUL, porque una frase de paso puede contener otros y solo NUL rompería la llamada a Argon2.

- `LoginRequest` y `User` como esquemas zod (D-6): `username` 1–60, `password` 1–256, `.strict()`. Un `ZodValidationPipe` en la interfaz produce `400 VALIDATION_FAILED` con `details: [{ path, message }]`, sin incluir valores recibidos.
- **Ubicación: `apps/api/src/interface/auth/auth-contracts.ts`** (decisión de la propietaria). `zod` se añade como dependencia de `apps/api`. No se toca `packages/shared`, ni el `Makefile`, ni el `Dockerfile` de la API para compilarlo.
  - **Desviación consciente del DoD común** del backlog ("coincide con `openapi.yaml` y con el esquema zod de `packages/shared`"): el contrato sigue coincidiendo con `openapi.yaml`, pero el esquema zod no vive todavía en `shared`, porque hoy la API CommonJS no puede cargar `shared` (fuente ESM sin build) y resolverlo aquí ampliaría el ticket con cambios de build e imagen que nada en E1-1.4 necesita.
  - **Seguimiento**: mover `LoginRequest` y `User` a `packages/shared` cuando la web los necesite (E1-1.7 o un change propio), decidiendo entonces cómo consume la API el paquete (lo que `scaffold-web-skeleton` dejó pendiente de anotar en ADR-0002).
- Errores de aplicación: clases con un `code` estable en `application/auth/errors.ts`. Un mapa en la interfaz (`application-error-http.ts`) los traduce: `InvalidCredentialsError → 401 INVALID_CREDENTIALS`, `UnauthenticatedError → 401 UNAUTHENTICATED`, `LoginRateLimitedError → 429 RATE_LIMITED` con cabecera `Retry-After`. `AllExceptionsFilter` consulta ese mapa antes de su ruta actual; el comportamiento de `api-skeleton` no cambia.

### 8. Registro de eventos (A09)

Puerto `AuthEventLog` con `loginFailed({ username, clientAddress, at })` y `loginBlocked({ username, clientAddress, at, retryAfterSeconds })`; adaptador sobre `Logger` de Nest (contexto `Auth`), una línea por evento con `event=auth.login.failed|auth.login.blocked`. Nunca se registra la contraseña, el hash, la cookie ni el `sid`. El `username` se registra recortado a 60 caracteres y con los caracteres de control sustituidos (sin inyección de líneas); no se registra si el usuario existía (la distinción no aporta y evita una lista de usuarios válidos en los logs). Los logins correctos y los logouts no se registran (A09 "deliberadamente ligero").

### 9. Configuración

- `readSessionConfig(env)` (pura, con test unitario): `SESSION_SECRET` obligatoria, ≥ 32 caracteres, sin valor por defecto; `SESSION_COOKIE_SECURE` según la decisión 4. El error nombra la variable y nunca su valor. `main.ts` falla al arrancar si no es válida.
- `.env.example` añade `SESSION_SECRET=` y `SESSION_COOKIE_SECURE=` vacías. `docker compose` exige `SESSION_SECRET` (`${SESSION_SECRET:?set SESSION_SECRET in .env}`) en `api` y pasa `SESSION_COOKIE_SECURE` con el valor por defecto `false` comentado. Cómo generar el secreto (`openssl rand -base64 48`) se documenta en `CLAUDE.md`; nunca se escribe un valor.

### 10. Estrategia de pruebas (TDD)

| Nivel       | Fichero(s)                                                                    | Qué cubre                                                                                                                                                                                           |
| ----------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unitario    | `src/application/auth/*.spec.ts`                                              | `Login`, `Logout`, `GetCurrentUser`, `LoginAttemptLimiter` con dobles en memoria (`UserRepository`, `PasswordHasher`, `Clock` falso, `SessionHandle` espía, `AuthEventLog` espía); sin Nest ni base |
| Unitario    | `src/interface/**/*.spec.ts`, `test/session-config.spec.ts`                   | `readSessionConfig`, saneado del registro, mapa de errores                                                                                                                                          |
| Contrato    | `test/auth.e2e-spec.ts`                                                       | Flujo HTTP con supertest: `UserRepository` en memoria con hashes Argon2id generados en el test, `MemoryStore`, reloj falso y contraseñas aleatorias por ejecución                                   |
| Integración | `test/integration/{user-repository,password-hasher,auth-session}.int-spec.ts` | `PrismaUserRepository`, `Argon2PasswordHasher` contra hashes de `runSeed`, y el flujo completo con `connect-pg-simple` sobre la tabla `session` real                                                |

Las contraseñas de los tests se generan en cada ejecución (`crypto.randomBytes`) y se siembran con `runSeed` del _seed_ real o con usuarios creados en el test; ningún literal de las contraseñas semilla. La comprobación con las contraseñas reales de `demo` y `demo2` (las del entorno) se hace a mano en `docker compose`.

## Risks / Trade-offs

- [**Riesgo aceptado: denegación de servicio dirigida.** Con la clave por `username`, cualquiera que conozca un nombre de usuario puede bloquearlo 15 minutos con 3 intentos fallidos, y repetirlo indefinidamente] → aceptado por la propietaria: es una aplicación personal con dos cuentas, los nombres no son públicos y el bloqueo no da acceso a nada. A cambio, el límite no se esquiva cambiando de IP. Si el producto pasara a tener más usuarias, revisar la clave (p. ej., pareja usuario + IP con un tope global por usuario).
- [Saturación del almacén de intentos con nombres aleatorios] → acotado por `MAX_TRACKED_KEYS`, sin expulsar bloqueos activos y con cierre en fallo (decisión 6); en el peor caso es otra forma de denegación de servicio, no de acceso.
- [El conteo vive en memoria: se reinicia con la API y no se comparte entre réplicas] → una réplica (§8.2); si se escalara, mover `LoginAttemptStore` a PostgreSQL sin tocar el caso de uso.
- [`trust proxy` confía en el primer salto: si la API se expusiera sin proxy, `X-Forwarded-Proto` y `X-Forwarded-For` serían falsificables] → solo afectaría a la marca `Secure` y a la IP registrada, nunca al límite de intentos (su clave no usa la IP); la API no publica puerto en compose y en el clúster solo la alcanza el Ingress; se anota junto a la configuración.
- [`SESSION_COOKIE_SECURE=false` olvidado en un entorno con TLS] → solo compose lo pone a `false` por defecto; el código, sin variable, usa `Secure`.
- [Argon2id (64 MiB) en cada login y en el ficticio ralentiza los tests de contrato] → pocos logins por test; si molestara, el test puede inyectar un hasher con parámetros bajos para crear los hashes, nunca para la verificación del adaptador real.
- [`express-session` toma la hora de `Date`, no del puerto `Clock`] → no afecta al limitador; la caducidad de sesión con reloj controlado es de E1-1.5 (decisión 3).
- [El temporizador de purga de `connect-pg-simple` mantiene vivo el proceso en tests] → cierre explícito del almacén en `onModuleDestroy` y `app.close()` en los tests.
- [Los esquemas zod duplican en `apps/api` lo que algún día estará en `shared`] → un solo fichero, con seguimiento anotado en la decisión 7.
- [Opciones de `express-session` y `connect-pg-simple` usadas aquí (`createTableIfMissing`, `rolling`, `unset`, `req.session.regenerate`, purga y cierre del almacén) no se han comprobado contra las versiones que se instalarán] → la tarea 1.4 las comprueba en los tipos y la documentación de la versión fijada antes de usarlas; si alguna difiere, se ajusta este diseño antes de seguir.

## Migration Plan

1. Aplicar en la rama `feature/add-session-login-logout`.
2. Sin migraciones: `session` ya existe. Añadir `SESSION_SECRET` (generado localmente, ≥ 32 caracteres) al `.env` git-ignorado; `make compose-up` y probar login/logout con `demo` y `demo2` usando las contraseñas que facilita la propietaria.
3. Retroceso: revertir el commit; las filas de `session` creadas se pueden truncar sin efecto en otros datos.

## Decisiones de la propietaria

Respuestas a las preguntas que dejaba abiertas la primera versión de este diseño:

- **Clave del conteo de intentos → `username` normalizado** (recorte + minúsculas), sin la IP. Los usuarios inexistentes cuentan igual. Riesgo de denegación de servicio dirigida aceptado (ver _Risks_). Detalle en la decisión 6.
- **Esquemas zod → en `apps/api/src/interface/auth/`** en este ticket, sin tocar `packages/shared`. Desviación del DoD común y seguimiento anotados en la decisión 7.
- **Los fallos sueltos no caducan**: el conteo solo vuelve a 0 con un login correcto o al terminar un bloqueo (decisión 6).
- **Actualización de `docs/arquitectura.md` §5.1 y §5.7 aprobada** (tarea 8.3): limitador propio `LoginAttemptLimiter` por usuario en lugar de `@nestjs/throttler`, y cookie `Secure` por defecto, desactivable con `SESSION_COOKIE_SECURE=false` para compose.
