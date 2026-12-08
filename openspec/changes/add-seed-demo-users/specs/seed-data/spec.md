# seed-data Specification

## Purpose

Define los datos semilla de las dos usuarias de prueba (`demo` y `demo2`): idempotentes, con contraseñas tomadas del entorno y guardadas solo como hash, para poder regenerar la base y probar el acceso sin secretos en el repositorio.

## ADDED Requirements

### Requirement: Test users are seeded

El _seed_ SHALL crear exactamente dos usuarias en `app_user`, con `username` `demo` y `demo2`, cada una con un `id` fijo (el mismo en cada ejecución y en cada entorno) y un `password_hash` no vacío.

#### Scenario: Seed on an empty database

- **WHEN** se ejecuta el _seed_ sobre una base migrada y sin usuarias
- **THEN** `app_user` contiene exactamente dos filas, con `username` `demo` y `demo2`, y sus `id` fijos

#### Scenario: Identifiers are stable across environments

- **WHEN** se ejecuta el _seed_ sobre dos bases vacías distintas
- **THEN** `demo` tiene el mismo `id` en ambas, y `demo2` también

### Requirement: Seed is idempotent

Ejecutar el _seed_ una o más veces sobre la misma base SHALL dejar las mismas filas, sin duplicados ni errores.

#### Scenario: Running the seed twice

- **WHEN** se ejecuta el _seed_ dos veces seguidas con las mismas contraseñas
- **THEN** `app_user` sigue con exactamente dos filas, con los mismos `id`, `username` y `created_at`

#### Scenario: Existing hash is not rewritten

- **WHEN** se ejecuta el _seed_ otra vez con la contraseña con la que se generó el hash guardado
- **THEN** el `password_hash` de cada usuaria no cambia

#### Scenario: Seed recovers a lost volume

- **WHEN** se vacía `app_user` y se vuelve a ejecutar el _seed_
- **THEN** las dos usuarias reaparecen con los mismos `id` y `username`

#### Scenario: Password rotation

- **WHEN** se ejecuta el _seed_ con una contraseña distinta de la guardada para `demo`
- **THEN** el `password_hash` de `demo` pasa a verificar la nueva contraseña, y `demo2` no cambia

### Requirement: Passwords come from the environment and are stored only as hashes

Las contraseñas SHALL leerse de `SEED_USER1_PASSWORD` (`demo`) y `SEED_USER2_PASSWORD` (`demo2`), y SHALL guardarse solo como hash Argon2id. La contraseña en claro SHALL NOT aparecer en la base, en la salida del _seed_ ni en el repositorio.

#### Scenario: Stored value is an Argon2id hash

- **WHEN** se ejecuta el _seed_ y se lee `password_hash` de `demo`
- **THEN** el valor empieza por `$argon2id$`, no contiene la contraseña en claro, y verifica correctamente contra esa contraseña

#### Scenario: Wrong password does not verify

- **WHEN** se verifica el `password_hash` de `demo` contra una contraseña distinta de la sembrada
- **THEN** la verificación es negativa

#### Scenario: Each user has its own password

- **WHEN** se ejecuta el _seed_ con contraseñas distintas para cada usuaria
- **THEN** el hash de `demo` solo verifica con la primera y el de `demo2` solo con la segunda

#### Scenario: Seed output hides secrets

- **WHEN** se ejecuta el _seed_ y se captura su salida
- **THEN** la salida no contiene ninguna de las contraseñas ni ningún hash

### Requirement: Missing passwords stop the seed

Si falta `SEED_USER1_PASSWORD` o `SEED_USER2_PASSWORD`, o está vacía, el _seed_ SHALL terminar con error y código de salida distinto de cero, SHALL nombrar en el mensaje cada variable que falta y SHALL NOT escribir nada en la base.

#### Scenario: One variable missing

- **WHEN** se ejecuta el _seed_ sin `SEED_USER2_PASSWORD`
- **THEN** termina con error que menciona `SEED_USER2_PASSWORD` y `app_user` no tiene filas nuevas, tampoco la de `demo`

#### Scenario: Empty variable

- **WHEN** se ejecuta el _seed_ con `SEED_USER1_PASSWORD` definida pero vacía
- **THEN** termina con error que menciona `SEED_USER1_PASSWORD`

#### Scenario: Both variables missing

- **WHEN** se ejecuta el _seed_ sin ninguna de las dos variables
- **THEN** el mensaje de error nombra ambas

### Requirement: No secrets in the repository

El repositorio SHALL NOT contener las contraseñas de `demo` ni `demo2` en ningún fichero (código, tests, compose, `.env.example`, README ni documentación). `.env.example` SHALL declarar `SEED_USER1_PASSWORD` y `SEED_USER2_PASSWORD` con valor vacío.

#### Scenario: Template declares the variables empty

- **WHEN** se lee `.env.example`
- **THEN** `SEED_USER1_PASSWORD` y `SEED_USER2_PASSWORD` aparecen con valor vacío

#### Scenario: Tests do not embed passwords

- **WHEN** se revisan los tests del _seed_
- **THEN** las pruebas que ejercitan el _seed_ real (base de datos y proceso) generan sus contraseñas en cada ejecución o las toman del entorno, y ningún fichero contiene la contraseña de `demo` ni la de `demo2`; los valores literales de relleno que solo prueban la validación de la configuración (por ejemplo, `x`) no son contraseñas de ninguna cuenta y se admiten
