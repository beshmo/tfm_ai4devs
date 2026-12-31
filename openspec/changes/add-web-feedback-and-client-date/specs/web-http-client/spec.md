# Spec Delta

## ADDED Requirements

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
