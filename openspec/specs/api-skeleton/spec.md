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

Las peticiones con cuerpo SHALL llevar `Content-Type: application/json`; en otro caso la API SHALL responder `415` con `code` `UNSUPPORTED_MEDIA_TYPE`.

#### Scenario: Wrong content type

- **WHEN** se envía una petición con cuerpo y `Content-Type: text/plain`
- **THEN** la respuesta es `415` con `code` `UNSUPPORTED_MEDIA_TYPE`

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

Ante un fallo inesperado de la base de datos, el registro del servidor SHALL identificar el tipo de error, su código si lo tiene y, cuando pueda distinguirse del mensaje, dónde ocurrió (si no, no se registra ninguna posición), y SHALL NOT incluir el mensaje original, que puede contener la fila rechazada o los valores enviados.

#### Scenario: Database failure while saving

- **WHEN** la base de datos rechaza una escritura con un error cuyo mensaje contiene el texto enviado por la usuaria
- **THEN** la respuesta es `500` `INTERNAL_ERROR`, y ni la respuesta ni el registro contienen ese texto

#### Scenario: Other unexpected failure

- **WHEN** un controlador lanza un error no previsto que no procede de la base de datos
- **THEN** el registro conserva el mensaje y la traza, y la respuesta no los incluye
