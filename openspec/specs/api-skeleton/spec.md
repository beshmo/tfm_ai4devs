# api-skeleton Specification

## Purpose

Define el comportamiento base de la API HTTP: prefijo común, sonda de salud, formato único de error y fronteras entre capas, sobre el que se construyen todos los casos de uso.

## Requirements

### Requirement: Health probe

La API SHALL exponer `GET /api/health` sin exigir sesión, y responder `200` con el cuerpo `{"status":"ok"}`.

#### Scenario: Health without session

- **WHEN** se hace `GET /api/health` sin cookie de sesión
- **THEN** la respuesta es `200` con `{"status":"ok"}`

### Requirement: Common error schema

Toda respuesta de error SHALL usar el esquema `Error` de `docs/api/openapi.yaml` (`code`, `message` y `details` opcional) y SHALL NOT incluir trazas ni rutas internas.

#### Scenario: Unknown route

- **WHEN** se solicita una ruta inexistente bajo `/api`
- **THEN** la respuesta es `404` con `code` `NOT_FOUND` y sin trazas

#### Scenario: Unexpected failure

- **WHEN** un controlador lanza un error no previsto
- **THEN** la respuesta es `500` con `code` `INTERNAL_ERROR`, y el cuerpo no contiene la traza ni el mensaje original del error

### Requirement: Body size limit

La API SHALL rechazar los cuerpos de más de 100 kB con `413` y `code` `PAYLOAD_TOO_LARGE`.

#### Scenario: Oversized body

- **WHEN** se envía un `POST` con un cuerpo JSON de más de 100 kB
- **THEN** la respuesta es `413` con `code` `PAYLOAD_TOO_LARGE`

#### Scenario: Body at the limit

- **WHEN** se envía un cuerpo JSON de exactamente 100 kB o menos
- **THEN** no se rechaza por tamaño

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

### Requirement: Inward-only layer dependencies

El código de `domain/` y `application/` SHALL NOT importar `@nestjs/*` ni `@prisma/client`, y la comprobación de lint SHALL fallar si lo hace.

#### Scenario: Forbidden import in domain

- **WHEN** un fichero de `apps/api/src/domain` importa `@nestjs/common`
- **THEN** `pnpm eslint .` termina con error

#### Scenario: Forbidden import in application

- **WHEN** un fichero de `apps/api/src/application` importa `@prisma/client`
- **THEN** `pnpm eslint .` termina con error

### Requirement: Runnable test suite

`pnpm test` SHALL ejecutar la suite real de `apps/api` (unitarios y contrato) y fallar si algún test falla.

#### Scenario: Failing test fails the command

- **WHEN** un test de `apps/api` falla
- **THEN** `pnpm test` termina con código distinto de 0

### Requirement: Error logs carry no record contents

Ante un fallo inesperado de la base de datos, el registro del servidor SHALL identificar el tipo de error, su código si lo tiene, su SQLSTATE si Prisma lo expone y, cuando pueda distinguirse del mensaje, dónde ocurrió (si no, no se registra ninguna posición), y SHALL NOT incluir el mensaje original, que puede contener la fila rechazada o los valores enviados.

#### Scenario: Database failure while saving

- **WHEN** la base de datos rechaza una escritura con un error cuyo mensaje contiene el texto enviado por la usuaria
- **THEN** la respuesta es `500` `INTERNAL_ERROR`, y ni la respuesta ni el registro contienen ese texto

#### Scenario: Violated check constraint

- **WHEN** la base de datos rechaza una escritura porque incumple un `CHECK`
- **THEN** la respuesta es `500` `INTERNAL_ERROR` sin el SQLSTATE, y el registro contiene el SQLSTATE `23514`, pero no el nombre de la restricción ni los valores de la fila

#### Scenario: User text that imitates an error code

- **WHEN** la fila rechazada contiene un texto que imita un código de error de la base de datos
- **THEN** el registro contiene solo el SQLSTATE real, y no el imitado

#### Scenario: Database error without a valid SQLSTATE

- **WHEN** el error de base de datos no expone un SQLSTATE, o el valor expuesto no son exactamente 5 caracteres `0-9` o `A-Z`
- **THEN** el registro lleva el tipo de error, su código si lo tiene y las posiciones, sin SQLSTATE ni el valor descartado

#### Scenario: Other unexpected failure

- **WHEN** un controlador lanza un error no previsto que no procede de la base de datos
- **THEN** el registro conserva el mensaje y la traza, y la respuesta no los incluye

### Requirement: Bounded validation details

La lista `details` de un error de validación SHALL tener como máximo 20 entradas, las primeras y en su orden, y cada `path` SHALL tener como máximo 100 caracteres Unicode (puntos de código), conservando los primeros y sin partir ninguno. El recorte SHALL NOT cambiar el estado, el `code` ni el `message` de la respuesta.

#### Scenario: Too many invalid fields

- **WHEN** se envía `POST /api/auth/login` sin sesión con miles de propiedades desconocidas en un cuerpo de menos de 100 kB
- **THEN** la respuesta es `400` con `code` `VALIDATION_FAILED`, el `message` habitual y exactamente 20 entradas en `details`

#### Scenario: Over-long property name

- **WHEN** se envía una propiedad desconocida cuyo nombre ocupa 90 kB
- **THEN** la respuesta es `400` `VALIDATION_FAILED` y su `path` son los 100 primeros caracteres del nombre

#### Scenario: Property name with emojis over the limit

- **WHEN** se envía una propiedad desconocida cuyo nombre son 101 emojis de un solo punto de código
- **THEN** su `path` son los 100 primeros emojis enteros, sin ningún sustituto Unicode suelto

#### Scenario: Details within the limits

- **WHEN** un error de validación tiene 20 entradas o menos y ningún `path` pasa de 100 caracteres
- **THEN** `details` se devuelve completo y sin modificar
