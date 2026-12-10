# Spec Delta

## ADDED Requirements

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
