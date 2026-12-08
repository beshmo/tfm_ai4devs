# access-persistence Specification

## Purpose

Define el esquema de base de datos de acceso (usuarios y sesiones), su ciclo de migraciones sin deriva y el entorno local de PostgreSQL, sin secretos en el repositorio, sobre los que se construyen el _seed_, el login y la sesión.

## Requirements

### Requirement: User account table

La base de datos SHALL tener una tabla `app_user` con `id` (uuid generado por la base), `username` (hasta 60 caracteres, único), `password_hash` (texto, obligatorio) y `created_at` (marca de tiempo con zona, por defecto la actual).

#### Scenario: Duplicate username is rejected

- **WHEN** se inserta un segundo `app_user` con un `username` ya existente
- **THEN** la base rechaza la inserción por violación de unicidad y la fila original no cambia

#### Scenario: Identifier and timestamp are generated

- **WHEN** se inserta un `app_user` con solo `username` y `password_hash`
- **THEN** la fila queda con un `id` uuid y un `created_at` rellenados por la base

#### Scenario: Missing password hash is rejected

- **WHEN** se inserta un `app_user` sin `password_hash`
- **THEN** la base rechaza la inserción

### Requirement: Session table

La base de datos SHALL tener una tabla `session` con la forma que espera `connect-pg-simple`: `sid` (clave primaria), `sess` (JSON obligatorio) y `expire` (marca de tiempo obligatoria), con un índice sobre `expire`. La tabla SHALL crearla una migración, nunca la librería de sesiones.

#### Scenario: Session row round-trip

- **WHEN** se inserta una fila con `sid`, `sess` JSON y `expire`, y se lee por `sid`
- **THEN** se obtienen los mismos valores

#### Scenario: Duplicate session identifier is rejected

- **WHEN** se inserta una segunda fila con un `sid` existente
- **THEN** la base rechaza la inserción

#### Scenario: Expiry index exists

- **WHEN** se consultan los índices de la tabla `session` tras aplicar las migraciones
- **THEN** existe el índice `IDX_session_expire` sobre `expire`

### Requirement: Migrations apply from scratch without drift

Las migraciones versionadas SHALL aplicarse sobre una base vacía con `prisma migrate deploy`, y el esquema resultante SHALL coincidir con `schema.prisma` sin diferencias.

#### Scenario: Deploy on an empty database

- **WHEN** se ejecuta `prisma migrate deploy` contra una base de datos vacía
- **THEN** el comando termina con éxito y existen las tablas `app_user` y `session`

#### Scenario: No drift between schema and database

- **WHEN** se compara `schema.prisma` con la base migrada
- **THEN** la comparación no encuentra diferencias

#### Scenario: Deploy is repeatable

- **WHEN** se ejecuta `prisma migrate deploy` por segunda vez sobre la misma base
- **THEN** el comando termina con éxito sin aplicar nada nuevo

### Requirement: Local PostgreSQL environment

El repositorio SHALL ofrecer un servicio `postgres` en `docker compose` con volumen persistente y comprobación de salud, configurado solo por variables de entorno.

#### Scenario: Database starts healthy

- **WHEN** se levanta el servicio `postgres` con las variables definidas
- **THEN** el servicio pasa a `healthy` y acepta conexiones con `DATABASE_URL`

#### Scenario: Data survives a restart

- **WHEN** se detiene y se vuelve a levantar el servicio sin borrar el volumen
- **THEN** los datos insertados antes siguen presentes

### Requirement: No secrets in the repository

El repositorio SHALL incluir un `.env.example` con todas las variables de configuración de base de datos con valor vacío, y SHALL NOT contener credenciales ni valores reales en `.env.example`, en el compose ni en los tests. El fichero `.env` SHALL estar ignorado por git.

#### Scenario: Template has empty values

- **WHEN** se lee `.env.example`
- **THEN** cada variable aparece con valor vacío

#### Scenario: Local env file is ignored

- **WHEN** se crea un fichero `.env` en la raíz
- **THEN** `git status` no lo muestra como pendiente de añadir

### Requirement: Isolated integration test database

La suite de integración SHALL ejecutarse contra PostgreSQL real en una base de datos creada solo para la ejecución, con las migraciones aplicadas, y SHALL dejar las tablas vacías entre tests. No SHALL tocar la base de desarrollo.

#### Scenario: Tests do not leak data

- **WHEN** un test inserta un `app_user` y termina
- **THEN** el siguiente test encuentra `app_user` vacía

#### Scenario: Run uses its own database

- **WHEN** se ejecuta la suite de integración
- **THEN** las lecturas y escrituras van a una base distinta de la de desarrollo, que se elimina al terminar
