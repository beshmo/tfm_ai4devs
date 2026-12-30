# client-date Specification

## Purpose

Define cómo recibe la API la fecha local del navegador ("hoy", RNF-4) en las escrituras, qué margen acepta y en qué orden se comprueba frente a la sesión y al resto de la petición.

## Requirements

### Requirement: Client date on writes

Toda operación de escritura fuera de `/api/auth` SHALL exigir la cabecera `X-Client-Date` con una fecha de calendario `AAAA-MM-DD` válida. Si falta o está mal formada, la respuesta SHALL ser `400` con `code` `CLIENT_DATE_INVALID`, sin guardar nada y sin repetir el valor recibido.

#### Scenario: Missing header

- **WHEN** se envía una escritura válida sin `X-Client-Date` o con la cabecera vacía
- **THEN** la respuesta es `400` `CLIENT_DATE_INVALID` y no se guarda nada

#### Scenario: Malformed header

- **WHEN** la cabecera es `2026-2-3`, `2026-02-30`, `2026-11-23T10:00:00Z` o está repetida
- **THEN** la respuesta es `400` `CLIENT_DATE_INVALID` y no se guarda nada

#### Scenario: New write operations are covered by default

- **WHEN** una historia posterior añade una escritura fuera de `/api/auth` sin declarar nada
- **THEN** sin `X-Client-Date` responde `400` `CLIENT_DATE_INVALID`

### Requirement: Client date tolerance

La API SHALL aceptar `X-Client-Date` solo si dista como mucho un día de calendario de la fecha UTC del servidor. Fuera de ese margen SHALL responder `400` con `code` `CLIENT_DATE_INVALID` y SHALL NOT guardar nada.

#### Scenario: Within one day

- **GIVEN** en el servidor son las `2026-11-23T23:59:59Z`
- **WHEN** se envía una escritura válida con `2026-11-22`, `2026-11-23` o `2026-11-24`
- **THEN** se atiende

#### Scenario: Two days away

- **GIVEN** en el servidor son las `2026-11-23T23:59:59Z`
- **WHEN** se envía una escritura válida con `2026-11-21` o `2026-11-25`
- **THEN** la respuesta es `400` `CLIENT_DATE_INVALID` y no se guarda nada

#### Scenario: Month and year boundaries

- **GIVEN** en el servidor son las `2027-01-01T00:00:00Z`
- **WHEN** se envía una escritura válida con `2026-12-31`
- **THEN** se atiende

### Requirement: Operations without client date

Las lecturas y las operaciones de `/api/auth` SHALL atenderse sin `X-Client-Date` y SHALL ignorar su valor si llega.

#### Scenario: Login, logout and reads

- **WHEN** se llama a login, logout, `GET /api/auth/me` o `GET /api/health` sin la cabecera o con un valor inválido
- **THEN** responden como si la cabecera no existiera

### Requirement: Client date check order

La API SHALL comprobar primero la sesión, después `X-Client-Date` y por último la ruta y el cuerpo frente a su esquema. Los rechazos de transporte (`415`, `413`, JSON mal formado, cuerpo ilegible y ruta con una codificación inválida, como `%ZZ`) SHALL poder ocurrir antes que las tres y SHALL NOT incluir datos ni repetir lo recibido.

#### Scenario: Session before client date

- **WHEN** se envía una escritura sin sesión y sin `X-Client-Date`
- **THEN** la respuesta es `401` `UNAUTHENTICATED`

#### Scenario: Client date before input validation

- **WHEN** se envía con sesión una escritura sin `X-Client-Date`, con un `id` de ruta y un cuerpo inválidos
- **THEN** la respuesta es `400` `CLIENT_DATE_INVALID`

#### Scenario: Transport rejection with a session

- **WHEN** se envía con sesión y sin `X-Client-Date` un cuerpo que no es JSON o de más de 100 kB
- **THEN** la respuesta es `415` o `413`, respectivamente

#### Scenario: Badly encoded path

- **WHEN** se envía una escritura, con sesión o sin ella, a una ruta con parámetro como `/api/objectives/abc%ZZ`
- **THEN** la respuesta es `400` `VALIDATION_FAILED` con un mensaje fijo que no repite la ruta, y no se guarda nada

#### Scenario: Malformed JSON does not echo the body

- **WHEN** se envía con sesión y sin `X-Client-Date` un cuerpo mal formado
- **THEN** la respuesta es `400` `VALIDATION_FAILED` con el mensaje `Request body is not valid JSON`, sin ningún fragmento del cuerpo

#### Scenario: Unreadable body before the session

- **WHEN** se envía sin sesión y sin `X-Client-Date` una escritura con `Content-Encoding: gzip` y un cuerpo que no es gzip
- **THEN** la respuesta es `400` `VALIDATION_FAILED` con un mensaje fijo, sin ningún fragmento del cuerpo
