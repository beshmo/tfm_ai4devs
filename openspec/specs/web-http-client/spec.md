# web-http-client Specification

## Purpose

Garantiza que todo el tráfico del frontend hacia la API pasa por un único cliente y que la pérdida de sesión se trata en un solo sitio, sin dejar datos de la usuaria en pantalla.

## Requirements

### Requirement: Single HTTP client

Toda petición del frontend a la API SHALL salir por el cliente HTTP único, con rutas relativas bajo `/api`, envío de cookies de sesión en el mismo origen y cuerpos JSON.

#### Scenario: Relative same-origin request

- **WHEN** un componente solicita datos a través del cliente
- **THEN** la petición va a una ruta relativa que empieza por `/api` e incluye la cookie de sesión

### Requirement: Session loss handling

Ante una respuesta `401` a cualquier petición, el cliente SHALL vaciar la caché de datos del servidor y emitir el aviso de sesión perdida.

#### Scenario: 401 clears the cache and notifies

- **GIVEN** la caché contiene datos de consultas previas y hay un suscriptor del aviso
- **WHEN** una petición recibe `401`
- **THEN** la caché queda vacía y el suscriptor recibe el aviso una vez

#### Scenario: Empty 401 body

- **WHEN** la respuesta `401` no tiene cuerpo
- **THEN** se vacía la caché y se emite el aviso igualmente

#### Scenario: Failed login is not a lost session

- **WHEN** la petición de inicio de sesión recibe `401` por credenciales incorrectas
- **THEN** no se emite el aviso de sesión perdida y el error llega al llamador

### Requirement: Other errors keep the error schema

Las respuestas de error distintas de `401` SHALL llegar al llamador como un error tipado con `code` y `message` del esquema `Error` de la API, sin vaciar la caché.

#### Scenario: Validation error

- **WHEN** la API responde `400` con `code` `VALIDATION_ERROR`
- **THEN** el llamador recibe un error con ese `code` y la caché no se modifica

#### Scenario: Network failure

- **WHEN** la petición falla por red
- **THEN** el llamador recibe un error distinguible de los de la API y la caché no se modifica

### Requirement: Waiting time is exposed

Cuando una respuesta de error lleva una cabecera `Retry-After` con un número entero de segundos no negativo, el error que recibe el llamador SHALL incluir ese tiempo. Si la cabecera falta o no es válida, el error SHALL indicarlo como ausente.

#### Scenario: Rate limited login

- **WHEN** el inicio de sesión recibe `429` con `Retry-After: 900`
- **THEN** el llamador recibe un error con estado `429`, `code` `RATE_LIMITED` y un tiempo de espera de 900 segundos, sin aviso de sesión perdida

#### Scenario: Missing or invalid header

- **WHEN** una respuesta de error no lleva `Retry-After` o lleva un valor que no es un entero no negativo
- **THEN** el error no tiene tiempo de espera y conserva su estado, `code` y `message`

### Requirement: Local date on writes

El cliente SHALL añadir a cada petición de escritura fuera de `/auth` la cabecera `X-Client-Date` con la fecha de calendario local del navegador, `AAAA-MM-DD`, en el momento de enviarla. Es escritura todo método distinto de `GET`, `HEAD` y `OPTIONS`, sin distinguir mayúsculas. Las lecturas y las peticiones a `/auth` SHALL NOT llevarla.

#### Scenario: Local date ahead of UTC

- **GIVEN** el navegador está en `Pacific/Auckland` y son las `2026-11-23T12:00:00Z`
- **WHEN** se envía una escritura
- **THEN** lleva `X-Client-Date: 2026-11-24`

#### Scenario: Local date behind UTC

- **GIVEN** el navegador está en `America/Los_Angeles` y son las `2026-11-23T03:00:00Z`
- **WHEN** se envía una escritura
- **THEN** lleva `X-Client-Date: 2026-11-22`

#### Scenario: Midnight passes with the application open

- **GIVEN** la aplicación se abrió el `2026-12-31` y ya se ha enviado una escritura
- **WHEN** pasa la medianoche local y se envía otra
- **THEN** la segunda lleva `X-Client-Date: 2027-01-01`

#### Scenario: Reads and authentication

- **WHEN** se envía una lectura, un inicio o un cierre de sesión
- **THEN** la petición no lleva `X-Client-Date`

#### Scenario: Path that only starts like auth

- **WHEN** se envía una escritura a `/authors`
- **THEN** lleva `X-Client-Date`
