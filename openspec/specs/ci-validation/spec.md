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

- **WHEN** falla cualquier paso de `make ci` (instalación, formato, lint, tipos, compilación, tests unitarios y de contrato, tests de integración o comprobación de la imagen)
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

### Requirement: Integration tests in the validation

`make ci` SHALL ejecutar los tests de integración contra un PostgreSQL real, de la misma versión que el de `docker compose`, y SHALL terminar en error si alguno falla o si la base de datos no llega a estar disponible.

#### Scenario: Integration test fails

- **WHEN** falla un test de integración
- **THEN** `make ci` termina con código distinto de 0

#### Scenario: Database not available

- **WHEN** PostgreSQL no arranca o no acepta conexiones dentro del tiempo límite
- **THEN** `make ci` termina con código distinto de 0 y un mensaje que indica la causa, sin ejecutar los tests de integración

#### Scenario: PostgreSQL version bump

- **WHEN** cambia la versión de PostgreSQL en `deploy/compose/docker-compose.yml`
- **THEN** la siguiente validación usa la versión nueva sin modificar ningún otro fichero

### Requirement: Throwaway database for the validation

La base de datos de la validación SHALL crearse en cada ejecución con una contraseña aleatoria, SHALL aceptar conexiones solo desde la propia máquina y SHALL eliminarse con sus datos al terminar. La validación SHALL NOT mostrar la contraseña en su salida ni usar o modificar el `.env`, el contenedor o los datos de desarrollo.

#### Scenario: Cleanup after success, failure or interruption

- **WHEN** los tests de integración terminan bien, fallan o se interrumpen con Ctrl-C o `SIGTERM`
- **THEN** no queda ningún contenedor ni volumen creado por la validación

#### Scenario: Development database untouched

- **WHEN** se ejecuta `make ci` en una máquina con `.env` o `DATABASE_URL` apuntando a la base de desarrollo
- **THEN** los tests usan solo la base desechable y el contenedor y el volumen de desarrollo no cambian

#### Scenario: Concurrent runs

- **WHEN** se ejecutan a la vez dos validaciones en la misma máquina, o una con el PostgreSQL de desarrollo en marcha
- **THEN** cada una usa su propia base de datos y su propio puerto, sin conflicto

#### Scenario: Password not logged

- **WHEN** se revisa la salida de `make ci`
- **THEN** no aparece la contraseña de la base desechable ni una URL de conexión que la contenga
