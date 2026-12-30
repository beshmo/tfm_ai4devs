# Spec Delta

## MODIFIED Requirements

### Requirement: JSON content type on writes

Las peticiones con cuerpo SHALL llevar `Content-Type: application/json`, con un `charset` y un `Content-Encoding` admitidos si los declaran; en otro caso, y también cuando una petición de formulario vacía (`application/x-www-form-urlencoded`, `Content-Length: 0`) declare un `charset` o un `Content-Encoding` no admitidos, la API SHALL responder `415` con `code` `UNSUPPORTED_MEDIA_TYPE` y un mensaje fijo que no repite el valor recibido, y SHALL NOT registrarlo como error del servidor.

#### Scenario: Wrong content type

- **WHEN** se envía una petición con cuerpo y `Content-Type: text/plain`
- **THEN** la respuesta es `415` con `code` `UNSUPPORTED_MEDIA_TYPE`

#### Scenario: Unsupported charset

- **WHEN** se envía un cuerpo JSON con `Content-Type: application/json; charset=iso-8859-1` o con un `charset` inexistente
- **THEN** la respuesta es `415` con `code` `UNSUPPORTED_MEDIA_TYPE`, no contiene el `charset` recibido y no se registra ningún error del servidor

#### Scenario: Unsupported content encoding

- **WHEN** se envía un cuerpo JSON con `Content-Encoding: foo`
- **THEN** la respuesta es `415` con `code` `UNSUPPORTED_MEDIA_TYPE`, no contiene la codificación recibida y no se registra ningún error del servidor

#### Scenario: Unsupported encoding on login without session

- **WHEN** se envía `POST /api/auth/login` sin sesión con un `charset` o un `Content-Encoding` no admitidos
- **THEN** la respuesta es `415` con `code` `UNSUPPORTED_MEDIA_TYPE` y no cuenta como intento fallido de acceso

#### Scenario: Empty form request with unsupported charset or content encoding

- **WHEN** se envía `Content-Type: application/x-www-form-urlencoded` con `Content-Length: 0` y un `charset` o un `Content-Encoding` no admitidos, con sesión o en el login sin ella
- **THEN** la respuesta es `415` con `code` `UNSUPPORTED_MEDIA_TYPE` y no se registra ningún error del servidor

#### Scenario: Supported charset and content encoding

- **WHEN** se envía un cuerpo JSON válido en `utf-16`, o comprimido con gzip y `Content-Encoding: gzip`
- **THEN** la petición se atiende con el contenido ya decodificado

## ADDED Requirements

### Requirement: Unreadable request body

Si el cuerpo no puede leerse por un defecto de la petición, la API SHALL responder `400` con `code` `VALIDATION_FAILED`, un mensaje fijo que no repite lo recibido y sin `details`, y SHALL NOT registrarlo como error del servidor. Un fallo del propio servidor al leerlo SHALL seguir respondiendo `500` con `code` `INTERNAL_ERROR`.

#### Scenario: Body that is not in the declared compression

- **WHEN** se envía `Content-Encoding: gzip` con un cuerpo que no es gzip
- **THEN** la respuesta es `400` con `code` `VALIDATION_FAILED` y sin `details`, no contiene ningún fragmento del cuerpo y no se registra ningún error del servidor

#### Scenario: Truncated compressed body

- **WHEN** se envía `Content-Encoding: gzip` con un gzip cortado antes del final
- **THEN** la respuesta es `400` con `code` `VALIDATION_FAILED` y sin `details`, y no se registra ningún error del servidor

#### Scenario: Unreadable body on login without session

- **WHEN** se envía `POST /api/auth/login` sin sesión con `Content-Encoding: gzip` y un cuerpo que no es gzip
- **THEN** la respuesta es `400` con `code` `VALIDATION_FAILED` y no cuenta como intento fallido de acceso

#### Scenario: Server failure while reading the body

- **WHEN** la lectura del cuerpo falla por una causa del servidor, como quedarse sin memoria al descomprimirlo
- **THEN** la respuesta es `500` con `code` `INTERNAL_ERROR` y el fallo se registra
