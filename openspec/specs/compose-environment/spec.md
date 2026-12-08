# compose-environment Specification

## Purpose

Garantiza el orden de arranque del entorno `docker compose`: la base de datos migrada y sembrada antes de la API, y la web solo cuando la API está sana.

## Requirements

### Requirement: Migrations and seed before traffic

Un servicio de arranque SHALL ejecutar las migraciones y el seed idempotente, y `api` SHALL no arrancar hasta que termine con éxito.

#### Scenario: Ordered startup

- **WHEN** se levanta el entorno con la base de datos vacía
- **THEN** `migrate-seed` termina con código 0 antes de que `api` pase a estar disponible

#### Scenario: Idempotent re-run

- **WHEN** se vuelve a ejecutar `docker compose up` sobre un volumen ya sembrado
- **THEN** el seed no duplica datos ni falla

#### Scenario: Failed migration blocks the API

- **WHEN** `migrate-seed` termina con un código distinto de 0
- **THEN** `api` no arranca y `docker compose up` informa del fallo

### Requirement: Health-gated startup

`postgres` y `api` SHALL declarar healthchecks, y cada servicio SHALL esperar a que su dependencia esté sana antes de arrancar.

#### Scenario: Web waits for a healthy API

- **WHEN** se levanta el entorno completo
- **THEN** `web` no arranca hasta que `GET /api/health` de `api` responde 200

#### Scenario: Migration waits for the database

- **WHEN** `postgres` aún no acepta conexiones
- **THEN** `migrate-seed` espera a que su healthcheck pase antes de ejecutarse
