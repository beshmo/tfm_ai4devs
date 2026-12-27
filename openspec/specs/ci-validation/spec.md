# ci-validation Specification

## Purpose

Garantiza que cada pull request y cada push a `main` pasa la misma validación que en local (`make ci`), sin secretos y sin publicar ni desplegar nada.

## Requirements

### Requirement: Validate pull requests and main

El workflow de validación SHALL ejecutarse en cada pull request (al abrirlo y al actualizarlo) y en cada push a `main`, y SHALL NOT ejecutarse por un push a otra rama sin pull request.

#### Scenario: Pull request opened or updated

- **WHEN** se abre un pull request o se le añaden commits
- **THEN** se ejecuta la validación y su resultado aparece como check del pull request

#### Scenario: Merge to main

- **WHEN** se hace merge de un pull request a `main`
- **THEN** se ejecuta la validación sobre el commit resultante en `main`

#### Scenario: Branch push without pull request

- **WHEN** se hace push a una rama distinta de `main` que no tiene pull request abierto
- **THEN** la validación no se ejecuta

### Requirement: Same command as local

El workflow SHALL validar ejecutando `make ci` y SHALL NOT repetir en su definición los pasos que `make ci` ya contiene.

#### Scenario: Validation step fails

- **WHEN** falla cualquier paso de `make ci` (instalación, formato, lint, tipos, compilación, tests o comprobación de la imagen)
- **THEN** el check termina en error

#### Scenario: Makefile pipeline changes

- **WHEN** se añade o se quita un paso del objetivo `ci` del `Makefile`
- **THEN** CI ejecuta el nuevo conjunto de pasos sin modificar el workflow

### Requirement: Toolchain versions match the images

El workflow SHALL usar las versiones de Node y pnpm declaradas en `apps/api/Dockerfile` y SHALL fallar si no puede leerlas.

#### Scenario: Version bump in the Dockerfile

- **WHEN** cambia la versión de Node o de pnpm en `apps/api/Dockerfile`
- **THEN** la siguiente validación usa la versión nueva sin modificar el workflow

#### Scenario: Version not found

- **WHEN** no se encuentra alguna de las dos versiones en `apps/api/Dockerfile`
- **THEN** el check falla antes de instalar dependencias, con un mensaje que nombra el fichero

### Requirement: Least-privilege validation

El workflow SHALL declarar únicamente el permiso `contents: read`, SHALL fijar cada acción por SHA de commit completo y SHALL NOT usar secretos, publicar imágenes ni desplegar.

#### Scenario: Workflow reviewed

- **WHEN** se lee el workflow
- **THEN** el único permiso es `contents: read`, toda acción está fijada por un SHA de 40 caracteres y no hay referencias a secretos, login en registros ni `kubectl`

#### Scenario: Clean runner without configuration

- **WHEN** la validación se ejecuta sin `.env`, `DATABASE_URL` ni `SESSION_SECRET`
- **THEN** `make ci` se completa sin necesitarlos

### Requirement: Bounded and non-redundant runs

El workflow SHALL limitar la duración de cada ejecución, SHALL cancelar la ejecución en curso de un pull request cuando llega un commit más reciente y SHALL NOT cancelar ejecuciones de `main`.

#### Scenario: New commit on a pull request

- **WHEN** llega un commit nuevo a un pull request con una validación en curso
- **THEN** la validación anterior se cancela y solo continúa la más reciente

#### Scenario: Consecutive merges to main

- **WHEN** se hacen varios merges seguidos a `main`
- **THEN** la validación de cada uno se ejecuta hasta el final
