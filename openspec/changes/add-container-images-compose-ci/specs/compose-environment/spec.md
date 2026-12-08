# Spec Delta

## Purpose

Permite a cualquier persona, incluida la revisora externa, levantar el producto completo en local con un único comando y datos de prueba reproducibles.

## ADDED Requirements

### Requirement: One-command startup

El repositorio SHALL incluir `deploy/compose/docker-compose.yml` que levante `postgres`, `api` y `web` con `docker compose up`.

#### Scenario: Fresh start

- **WHEN** se ejecuta `docker compose up --build` con un `.env` completo en un clon limpio
- **THEN** la aplicación responde en `http://localhost:8080` y `GET /api/health` devuelve 200

### Requirement: Migrations and seed before traffic

Un servicio de arranque SHALL ejecutar las migraciones y el seed idempotente, y `api` SHALL no arrancar hasta que termine con éxito.

#### Scenario: Ordered startup

- **WHEN** se levanta el entorno con la base de datos vacía
- **THEN** `migrate-seed` termina con código 0 antes de que `api` pase a estar disponible

#### Scenario: Idempotent re-run

- **WHEN** se vuelve a ejecutar `docker compose up` sobre un volumen ya sembrado
- **THEN** el seed no duplica datos ni falla

### Requirement: Configuration from environment

La configuración SHALL provenir de un `.env` basado en `.env.example`, que contiene solo claves con valores vacíos y ninguna contraseña real.

#### Scenario: Template has no values

- **WHEN** se lee `.env.example`
- **THEN** todas las claves sensibles (`DATABASE_URL`, `SESSION_SECRET`, `SEED_USER1_PASSWORD`, `SEED_USER2_PASSWORD`) están vacías

#### Scenario: Missing variable

- **WHEN** falta una variable obligatoria en `.env`
- **THEN** compose o el servicio falla al arrancar con un mensaje que nombra la variable

### Requirement: Database not exposed to the host

El servicio `postgres` SHALL NOT publicar puertos en el host y SHALL persistir los datos en un volumen con nombre.

#### Scenario: Only web is published

- **WHEN** se ejecuta `docker compose ps` con el entorno levantado
- **THEN** solo `web` publica un puerto en el host
