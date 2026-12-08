# image-ci-pipeline Specification

## Purpose

Garantiza que las imágenes de `api` y `web` se construyen y publican de forma automática y trazable desde CI, sin desplegar al clúster.

## Requirements

### Requirement: Build on every change

El workflow de GitHub Actions SHALL construir las imágenes `api` y `web` en cada push y pull request.

#### Scenario: Pull request build

- **WHEN** se abre o actualiza un pull request
- **THEN** ambas imágenes se construyen y el check falla si alguna construcción falla, sin publicar nada

### Requirement: Publish only from main

El workflow SHALL publicar las imágenes en GHCR únicamente en pushes a `main`, etiquetadas con el SHA del commit.

#### Scenario: Push to main

- **WHEN** se hace push a `main` y las construcciones tienen éxito
- **THEN** `ghcr.io/<owner>/<repo>/api:<sha>` y `.../web:<sha>` quedan publicadas

#### Scenario: Branch or PR run

- **WHEN** el workflow se ejecuta en una rama distinta de `main` o en un pull request
- **THEN** no se hace login ni push a GHCR

### Requirement: Least-privilege credentials

El workflow SHALL usar el `GITHUB_TOKEN` con permisos explícitos mínimos (`contents: read`, `packages: write` solo en el job de publicación) y SHALL NOT usar secretos personales.

#### Scenario: Permissions declared

- **WHEN** se lee el workflow
- **THEN** declara `permissions` explícitos y el permiso `packages: write` solo aparece en el job que publica

### Requirement: No cluster deployment

El workflow SHALL NOT desplegar en Kubernetes ni requerir credenciales de DOKS.

#### Scenario: No kubectl

- **WHEN** se revisa el workflow
- **THEN** no contiene pasos `kubectl` ni referencias a credenciales de DigitalOcean
