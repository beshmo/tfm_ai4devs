# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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
