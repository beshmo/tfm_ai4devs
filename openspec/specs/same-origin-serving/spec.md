# same-origin-serving Specification

## Purpose

Define la topología de mismo origen del entorno `docker compose`: la SPA y la API detrás de un único origen, sin CORS, como pide la arquitectura (D-1).

## Requirements

### Requirement: SPA and API on one origin

El entorno `docker compose` SHALL servir la SPA en `/` y la API bajo `/api` desde el mismo origen publicado, sin habilitar CORS.

#### Scenario: SPA at the root

- **WHEN** se hace `GET /` al origen publicado por `web`
- **THEN** la respuesta es `200` con el `index.html` de la SPA

#### Scenario: API health through the same origin

- **WHEN** se hace `GET /api/health` al mismo origen
- **THEN** la respuesta es `200` con `{"status":"ok"}`, sin cabeceras CORS

### Requirement: SPA route fallback

El servidor web SHALL responder con `index.html` a las rutas de la SPA que no correspondan a un fichero ni a `/api`.

#### Scenario: Deep link

- **WHEN** se solicita `/tasks` directamente
- **THEN** la respuesta es `200` con `index.html`

#### Scenario: Unknown API route is not masked

- **WHEN** se solicita una ruta inexistente bajo `/api`
- **THEN** la respuesta es la `404` de la API, no `index.html`

### Requirement: Compose service wiring

`docker-compose.yml` SHALL declarar los servicios `api` y `web`; `web` SHALL ser el único punto de entrada publicado para la aplicación, y `api` SHALL no publicar puerto al host.

#### Scenario: Only web is published

- **WHEN** se consulta la configuración resuelta de compose
- **THEN** `web` publica un puerto y `api` no publica ninguno
