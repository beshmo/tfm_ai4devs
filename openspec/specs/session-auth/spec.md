# session-auth Specification

## Purpose

Define cómo una usuaria de las cuentas semilla inicia y cierra sesión en la API, cómo se consulta la sesión actual y qué protecciones tiene el acceso (respuesta genérica, cookie segura, regeneración de sesión, límite de intentos y registro de fallos). Además, toda ruta de la API salvo el login y el health exige sesión por defecto, la sesión caduca a los 30 minutos de inactividad renovados en cada petición, la identidad se toma solo de la sesión y el aislamiento entre usuarias queda verificado.

## Requirements

### Requirement: Login with valid credentials

`POST /api/auth/login` con un `username` y `password` que verifican contra el hash guardado SHALL responder `200` con el cuerpo `User` (`{ "username": ... }`, sin otros campos) y SHALL establecer una sesión nueva ligada a esa usuaria.

#### Scenario: Seed user logs in

- **WHEN** `demo` envía su usuario y su contraseña correctos a `POST /api/auth/login`
- **THEN** la respuesta es `200` con exactamente `{ "username": "demo" }` y una cabecera `Set-Cookie` de sesión

#### Scenario: Second seed user logs in

- **WHEN** `demo2` envía sus credenciales correctas
- **THEN** la respuesta es `200` con `{ "username": "demo2" }`

#### Scenario: Response never exposes secrets

- **WHEN** un login termina con éxito
- **THEN** el cuerpo no contiene `id`, `password`, `passwordHash` ni el identificador de sesión

### Requirement: Session cookie attributes

La cookie de sesión SHALL llamarse `sid`, SHALL llevar `HttpOnly`, `SameSite=Strict` y `Path=/api`, y SHALL llevar `Secure` salvo que la configuración lo desactive explícitamente. Su valor SHALL estar firmado con un secreto tomado del entorno.

#### Scenario: Cookie flags on login

- **WHEN** un login termina con éxito
- **THEN** la cookie `sid` lleva `HttpOnly`, `SameSite=Strict` y `Path=/api`

#### Scenario: Secure by default

- **WHEN** la API se configura sin desactivar explícitamente la cookie segura y el login llega por HTTPS (directo o tras un proxy que lo declara)
- **THEN** la cookie `sid` lleva `Secure`

#### Scenario: Explicit opt-out for local HTTP

- **WHEN** la configuración desactiva explícitamente la cookie segura
- **THEN** la cookie `sid` no lleva `Secure` y el login funciona sobre `http://localhost`

### Requirement: Session secret is mandatory

La API SHALL negarse a arrancar si el secreto de sesión no está definido, está vacío o tiene menos de 32 caracteres, y SHALL NOT usar un secreto por defecto. Ningún valor real del secreto SHALL aparecer en el repositorio.

#### Scenario: Missing secret

- **WHEN** se arranca la API sin secreto de sesión
- **THEN** el arranque falla con un mensaje que nombra la variable que falta y no expone ningún valor

#### Scenario: Too short secret

- **WHEN** se arranca la API con un secreto de sesión de menos de 32 caracteres
- **THEN** el arranque falla con un mensaje que nombra la variable y no muestra su valor

#### Scenario: Template declares the variable empty

- **WHEN** se lee `.env.example`
- **THEN** la variable del secreto de sesión aparece con valor vacío

### Requirement: Session identifier is regenerated on login

Cada login correcto SHALL emitir un identificador de sesión nuevo y SHALL invalidar el que la petición traía, de modo que un identificador anterior al login nunca quede autenticado.

#### Scenario: Identifier changes on login

- **WHEN** una petición con una cookie `sid` válida hace login otra vez con éxito
- **THEN** la respuesta fija un `sid` distinto del enviado

#### Scenario: Previous identifier is no longer valid

- **WHEN** tras ese login se llama a `GET /api/auth/me` con el `sid` anterior
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

### Requirement: Session stores only the user identifier

La sesión persistida SHALL contener como datos propios solo el identificador de la usuaria, y SHALL guardarse en la tabla `session` existente de la base de datos.

#### Scenario: Session row after login

- **WHEN** un login termina con éxito contra PostgreSQL real
- **THEN** existe una fila en `session` cuyo `sess` contiene el `userId` de la usuaria y ningún `username`, contraseña ni hash

### Requirement: Generic response for invalid credentials

Un usuario inexistente y una contraseña incorrecta SHALL producir la misma respuesta: `401` con `code` `INVALID_CREDENTIALS` y el mismo `message`, sin cookie de sesión. La comprobación de la contraseña SHALL ejecutarse también cuando el usuario no existe, para no revelarlo por el tiempo de respuesta.

#### Scenario: Wrong password

- **WHEN** `demo` envía una contraseña incorrecta
- **THEN** la respuesta es `401` con `{ "code": "INVALID_CREDENTIALS", "message": "Invalid username or password" }` y sin `Set-Cookie` de sesión

#### Scenario: Unknown user

- **WHEN** se envía un `username` que no existe con cualquier contraseña
- **THEN** la respuesta es idéntica en estado, cuerpo y cabeceras relevantes a la de contraseña incorrecta

#### Scenario: Password is checked for unknown users

- **WHEN** se intenta entrar con un `username` inexistente
- **THEN** se ejecuta igualmente una verificación de contraseña con el mismo algoritmo, que resulta negativa

### Requirement: Login request validation

El cuerpo de `POST /api/auth/login` SHALL cumplir `LoginRequest` de `openapi.yaml`: `username` (1–60 caracteres, sin caracteres de control ni _surrogates_ sueltos) y `password` (1–256, sin NUL), ambos obligatorios y sin propiedades adicionales. Si no lo cumple, la respuesta SHALL ser `400` con `code` `VALIDATION_FAILED` y `details`, y SHALL NOT contar como intento fallido.

#### Scenario: Missing password

- **WHEN** se envía `{ "username": "demo" }`
- **THEN** la respuesta es `400` con `code` `VALIDATION_FAILED` y un `details` que señala `password`

#### Scenario: Unknown property

- **WHEN** se envía un cuerpo con `username`, `password` y una propiedad más
- **THEN** la respuesta es `400` con `code` `VALIDATION_FAILED`

#### Scenario: Over-long username

- **WHEN** se envía un `username` de 61 caracteres
- **THEN** la respuesta es `400` con `code` `VALIDATION_FAILED`

#### Scenario: Control characters and lone surrogates in the username

- **WHEN** se envía un `username` con un carácter de control (por ejemplo NUL) o un _surrogate_ suelto
- **THEN** la respuesta es `400` con `code` `VALIDATION_FAILED`, sin el valor, y no cuenta como intento fallido

#### Scenario: Validation errors do not echo the password

- **WHEN** una petición de login falla la validación
- **THEN** ni el cuerpo de la respuesta ni el registro contienen el valor de `password`

### Requirement: Failed login attempts are limited

Tras 3 intentos fallidos seguidos para el mismo `username`, cualquier intento siguiente con ese `username` SHALL responder `429` con `code` `RATE_LIMITED` y `Retry-After` (segundos que faltan, 900 justo tras el tercer fallo), sin comprobar las credenciales, durante 15 minutos desde el tercer fallo. Pasado el bloqueo, el conteo SHALL empezar de cero.

#### Scenario: Fourth attempt is blocked

- **WHEN** se hacen 3 logins fallidos seguidos con el mismo `username` y luego un cuarto intento
- **THEN** los tres primeros responden `401` `INVALID_CREDENTIALS` y el cuarto responde `429` con `code` `RATE_LIMITED` y `Retry-After: 900`

#### Scenario: Correct password is also blocked during the lockout

- **WHEN** durante el bloqueo se envían las credenciales correctas
- **THEN** la respuesta es `429` `RATE_LIMITED` y no se crea sesión

#### Scenario: Concurrent attempts over the limit are not reported as a lockout

- **GIVEN** 2 fallos seguidos de `demo` y dos logins correctos simultáneos
- **THEN** al menos uno responde `200` y el otro `200` o `429` `RATE_LIMITED` con `Retry-After: 1` (nunca `900`), y no se registra ningún evento de intento bloqueado

#### Scenario: Retry-After counts down

- **WHEN** con el reloj controlado han pasado 5 minutos desde el tercer fallo y se intenta de nuevo
- **THEN** la respuesta es `429` con `Retry-After: 600`

#### Scenario: Lockout ends after 15 minutes

- **WHEN** con el reloj controlado han pasado 15 minutos desde el tercer fallo y se envían las credenciales correctas
- **THEN** la respuesta es `200` y se crea la sesión

#### Scenario: Unknown and existing users are limited alike

- **WHEN** se hacen 3 intentos fallidos seguidos con un `username` inexistente y luego un cuarto
- **THEN** el cuarto responde `429` igual que con un usuario existente

### Requirement: Failed attempts are counted per username

El conteo de intentos fallidos SHALL llevarse por `username` normalizado (sin espacios iniciales ni finales y en minúsculas), con independencia de la dirección del cliente, y los `username` inexistentes SHALL contar igual que los existentes. Los fallos SHALL NOT caducar con el tiempo: el conteo solo vuelve a cero con un login correcto o al terminar un bloqueo.

#### Scenario: Same user from different clients shares the count

- **WHEN** se hacen 2 logins fallidos de `demo` desde una dirección de cliente, 1 más desde otra dirección y luego un cuarto intento desde una tercera
- **THEN** el cuarto responde `429` con `code` `RATE_LIMITED`

#### Scenario: Other users are not affected

- **WHEN** `demo` está bloqueada y `demo2` envía sus credenciales correctas
- **THEN** la respuesta a `demo2` es `200` y su conteo de fallos sigue en cero

#### Scenario: Username variants share the count

- **WHEN** se hacen logins fallidos con `"Demo"`, `" demo "` (con espacios alrededor) y `"DEMO"` y luego un cuarto intento con `demo`
- **THEN** el cuarto responde `429`

#### Scenario: Isolated failures do not expire

- **WHEN** con el reloj controlado se hacen 2 logins fallidos de `demo`, pasan 7 días sin ningún login correcto, se hace 1 fallo más y luego otro intento
- **THEN** ese último intento responde `429`

### Requirement: Successful login resets the failure count

Un login correcto fuera de bloqueo SHALL reiniciar a cero el conteo de fallos de su clave.

#### Scenario: Success between failures

- **WHEN** se hacen 2 logins fallidos, uno correcto y otros 2 fallidos con la misma clave, y luego un intento más con la contraseña correcta
- **THEN** ninguno responde `429` y el último responde `200`

### Requirement: Authentication failures are logged

Cada login con credenciales inválidas y cada intento rechazado por bloqueo SHALL dejar una línea de registro con el tipo de evento y el instante. El registro SHALL NOT contener contraseñas, hashes, cookies ni identificadores de sesión, y SHALL neutralizar caracteres de control de los valores recibidos.

#### Scenario: Failed login is logged without the password

- **WHEN** se hace un login con contraseña incorrecta
- **THEN** se registra un evento de fallo de autenticación y la salida del registro no contiene la contraseña enviada ni ningún hash

#### Scenario: Lockout is logged

- **WHEN** un intento se rechaza con `429`
- **THEN** se registra un evento de intento bloqueado

#### Scenario: Log injection is neutralised

- **WHEN** el adaptador de registro recibe un `username` o una dirección con saltos de línea u otros caracteres de control (defensa en profundidad: la validación ya rechaza `\p{Cc}` en `username`)
- **THEN** la entrada ocupa una sola línea y el valor va entre comillas

#### Scenario: Line separators that pass validation are neutralised

- **WHEN** se hace un login con un `username` que contiene U+2028 o U+2029 (no son `\p{Cc}`, así que superan la validación)
- **THEN** la respuesta es `401` y la entrada de registro ocupa una sola línea sin esos separadores

### Requirement: Logout destroys the session

`POST /api/auth/logout` con una sesión válida SHALL eliminar la sesión del almacén, SHALL expirar la cookie `sid` y SHALL responder `204` sin cuerpo. Sin sesión válida SHALL responder `401` con `code` `UNAUTHENTICATED`.

#### Scenario: Logout with a session

- **WHEN** una usuaria con sesión llama a `POST /api/auth/logout`
- **THEN** la respuesta es `204` y fija la cookie `sid` caducada con el mismo `Path=/api`

#### Scenario: Requests after logout are unauthenticated

- **WHEN** tras el logout se llama a `GET /api/auth/me` con la cookie anterior
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

#### Scenario: Session row is removed

- **WHEN** se hace logout contra PostgreSQL real
- **THEN** la fila de esa sesión ya no existe en `session`

#### Scenario: Logout without a session

- **WHEN** se llama a `POST /api/auth/logout` sin cookie de sesión
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

### Requirement: Current session user

`GET /api/auth/me` con una sesión válida SHALL responder `200` con el `User` de la usuaria de la sesión. Sin sesión, con una cookie desconocida o manipulada, o si la usuaria de la sesión ya no existe, SHALL responder `401` con `code` `UNAUTHENTICATED`.

#### Scenario: Active session

- **WHEN** tras un login correcto de `demo` se llama a `GET /api/auth/me` con su cookie
- **THEN** la respuesta es `200` con `{ "username": "demo" }`

#### Scenario: No session

- **WHEN** se llama a `GET /api/auth/me` sin cookie
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

#### Scenario: Tampered cookie

- **WHEN** se llama a `GET /api/auth/me` con una cookie `sid` cuya firma no corresponde al secreto
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

#### Scenario: Sessions are per user

- **WHEN** `demo` y `demo2` inician sesión cada una con su cookie y llaman a `GET /api/auth/me`
- **THEN** cada una recibe su propio `username`

### Requirement: Every API operation requires a session

Toda ruta registrada bajo `/api` que no sea pública SHALL exigir una sesión válida. Sin ella (sin cookie, con una cookie desconocida, manipulada, caducada o de una sesión cerrada) la respuesta SHALL ser `401` con exactamente `{ "code": "UNAUTHENTICATED", "message": ... }` del esquema `Error`, sin datos del recurso y sin crear una sesión nueva. La comprobación SHALL ocurrir antes de validar el cuerpo, la ruta o la consulta.

#### Scenario: Request without a cookie

- **WHEN** se llama a una ruta protegida (por ejemplo `GET /api/auth/me`) sin cookie de sesión
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`, el cuerpo solo contiene `code` y `message` y no hay `Set-Cookie` de sesión

#### Scenario: Unknown or tampered cookie

- **WHEN** se llama a una ruta protegida con una cookie `sid` que no corresponde a ninguna sesión o cuya firma no corresponde al secreto
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

#### Scenario: Closed session

- **WHEN** tras `POST /api/auth/logout` se llama a cualquier ruta protegida con la cookie anterior
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

#### Scenario: Session check precedes input validation

- **WHEN** se llama sin sesión a una ruta protegida de escritura con un cuerpo JSON que no cumple su esquema
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`, no `400`

#### Scenario: Unregistered path

- **WHEN** se llama sin sesión a una ruta bajo `/api` que no está registrada
- **THEN** la respuesta es `404` con `code` `NOT_FOUND` y sin datos

### Requirement: Public routes

Solo `POST /api/auth/login` y `GET /api/health` SHALL atenderse sin sesión. Cualquier otra ruta SHALL ser protegida por defecto, sin que cada ruta tenga que declararlo.

#### Scenario: Login without a session

- **WHEN** se llama a `POST /api/auth/login` sin cookie con credenciales válidas
- **THEN** la respuesta es `200`, no `401`

#### Scenario: Health without a session

- **WHEN** se llama a `GET /api/health` sin cookie
- **THEN** la respuesta es `200` con `{ "status": "ok" }`

#### Scenario: New routes are protected by default

- **WHEN** se registra una ruta nueva sin declararla pública y se llama sin sesión
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

### Requirement: Session expires after 30 minutes of inactivity

Una sesión SHALL dejar de ser válida cuando han pasado más de 30 minutos desde la última petición que la usó. La primera petición posterior SHALL responder como sin sesión (`401 UNAUTHENTICATED` en las rutas protegidas) y SHALL NOT recuperar la sesión. La caducidad SHALL aplicarse en el servidor, con independencia de que el cliente siga enviando la cookie.

#### Scenario: First request after the idle period

- **GIVEN** `demo` ha iniciado sesión y, con el reloj controlado, pasan 30 minutos y 1 segundo sin ninguna petición
- **WHEN** llama a `GET /api/auth/me` con su cookie
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

#### Scenario: Expired session is not revived

- **GIVEN** una petición ya ha respondido `401` por caducidad
- **WHEN** se repite inmediatamente con la misma cookie
- **THEN** la respuesta sigue siendo `401`

#### Scenario: Expiry over the persistent session store

- **GIVEN** las sesiones se guardan en la tabla `session` de PostgreSQL y el reloj está controlado
- **WHEN** pasan más de 30 minutos sin peticiones y se llama a una ruta protegida con la cookie
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

### Requirement: Each request renews the inactivity period

Cada petición atendida con una sesión válida SHALL reiniciar el conteo de 30 minutos de inactividad, tanto en la caducidad que conoce el servidor como en la de la cookie que recibe el cliente.

#### Scenario: Request before the limit restarts the count

- **GIVEN** `demo` ha iniciado sesión y, con el reloj controlado, pasan 29 minutos y hace `GET /api/auth/me` (respuesta `200`)
- **WHEN** pasan otros 29 minutos y vuelve a llamar a `GET /api/auth/me`
- **THEN** la respuesta es `200`, aunque desde el login hayan pasado 58 minutos

#### Scenario: Count runs from the last request

- **GIVEN** la secuencia anterior, con la última petición correcta en el minuto 58
- **WHEN** pasan 30 minutos y 1 segundo más sin peticiones y se llama a `GET /api/auth/me`
- **THEN** la respuesta es `401` con `code` `UNAUTHENTICATED`

#### Scenario: Renewal is persisted

- **GIVEN** las sesiones se guardan en PostgreSQL
- **WHEN** una petición autenticada se atiende en el minuto 29
- **THEN** la caducidad guardada de esa sesión pasa a ser 30 minutos después de esa petición y la cookie devuelta lleva una caducidad equivalente

### Requirement: User identity comes only from the session

La usuaria de cada operación SHALL obtenerse solo de la sesión. Ningún valor de identidad recibido en la ruta, la consulta, el cuerpo o las cabeceras SHALL cambiar la usuaria en cuyo nombre se atiende la petición.

#### Scenario: Foreign user id in the query

- **WHEN** `demo` llama a `GET /api/auth/me` con su cookie y con `?userId=` igual al identificador de `demo2`
- **THEN** la respuesta es `200` con `{ "username": "demo" }`

#### Scenario: Foreign user id in a header

- **WHEN** `demo` llama a `GET /api/auth/me` con su cookie y una cabecera que declara el identificador o el `username` de `demo2`
- **THEN** la respuesta es `200` con `{ "username": "demo" }`

### Requirement: Route protection is verified against the registered routes

La comprobación del `401` sin sesión SHALL recorrer la lista de rutas obtenida del enrutador de la aplicación en marcha, no una lista escrita a mano, y SHALL fallar si alguna ruta no pública responde algo distinto de `401 UNAUTHENTICATED`, si la lista de públicas encontrada difiere de `POST /api/auth/login` y `GET /api/health`, o si no encuentra ninguna ruta protegida.

#### Scenario: Every registered route is checked

- **WHEN** se ejecuta la comprobación sobre la aplicación actual
- **THEN** incluye al menos `POST /api/auth/logout` y `GET /api/auth/me` y cada una responde `401 UNAUTHENTICATED` sin sesión

#### Scenario: An unprotected route makes it fail

- **WHEN** se ejecuta la comprobación sobre una aplicación de prueba con una ruta adicional declarada pública por error
- **THEN** la comprobación informa de esa ruta como no protegida

#### Scenario: Routes of later stories are covered automatically

- **WHEN** una historia posterior registra una ruta nueva
- **THEN** la comprobación la incluye sin editar ninguna lista de rutas

### Requirement: Isolation between seed users is verified

Un test contra PostgreSQL real con las dos usuarias del _seed_, cada una con su propia sesión, SHALL comprobar que ninguna ve ni altera lo de la otra, y SHALL ofrecer el punto de extensión en el que cada historia posterior añade los casos de sus registros (un registro ajeno responde `404`, igual que uno inexistente, y no cambia). Las contraseñas SHALL NOT aparecer como literal en el repositorio.

#### Scenario: Each session resolves to its own user

- **WHEN** `demo` y `demo2` inician sesión en paralelo y cada una llama a `GET /api/auth/me` con su cookie
- **THEN** cada una recibe su propio `username` y nunca el de la otra

#### Scenario: Closing one session leaves the other intact

- **WHEN** `demo` cierra su sesión
- **THEN** `GET /api/auth/me` con la cookie de `demo2` sigue respondiendo `200` con `{ "username": "demo2" }`

#### Scenario: No password literal

- **WHEN** se revisa el código del test de aislamiento
- **THEN** las contraseñas de `demo` y `demo2` se obtienen del entorno (o se generan en cada ejecución para la base desechable) y no aparecen escritas en él
