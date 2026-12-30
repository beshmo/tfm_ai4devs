# Spec Delta

## MODIFIED Requirements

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
