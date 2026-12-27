# Spec Delta

## MODIFIED Requirements

### Requirement: Same command as local

El workflow SHALL validar ejecutando `make ci` y SHALL NOT repetir en su definición los pasos que `make ci` ya contiene.

#### Scenario: Validation step fails

- **WHEN** falla cualquier paso de `make ci` (instalación, formato, lint, tipos, compilación, tests unitarios y de contrato, tests de integración o comprobación de la imagen)
- **THEN** el check termina en error

#### Scenario: Makefile pipeline changes

- **WHEN** se añade o se quita un paso del objetivo `ci` del `Makefile`
- **THEN** CI ejecuta el nuevo conjunto de pasos sin modificar el workflow

## ADDED Requirements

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
