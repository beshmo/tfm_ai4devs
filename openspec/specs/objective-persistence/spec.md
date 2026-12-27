# objective-persistence Specification

## Purpose

Define cómo se guardan los objetivos de cada usuaria y qué garantiza la base de datos sobre ellos (dueña, título y longitudes), sea cual sea el código que los escriba.

## Requirements

### Requirement: Objective table

La base de datos SHALL tener una tabla `objective` con `id` (uuid generado por la base), `user_id`, `title` (obligatorio, hasta 200 caracteres), `description` y `measurement` (opcionales, hasta 2000 caracteres cada uno), `archived_at` (opcional; vacío significa activo), `created_at` (por defecto, la actual) y `updated_at` (obligatorio, sin valor por defecto en la base).

#### Scenario: Objective with only a title

- **WHEN** se crea un objetivo solo con su usuaria y su título
- **THEN** la fila queda con `id` y `created_at` generados por la base, `updated_at` con valor, y `description`, `measurement` y `archived_at` vacíos

#### Scenario: Two objectives with the same title

- **WHEN** una usuaria guarda dos objetivos con el mismo título
- **THEN** la base acepta los dos, con `id` distintos

#### Scenario: Title at the length limit

- **WHEN** se guarda un objetivo con un título de 200 caracteres
- **THEN** la base lo acepta sin recortarlo

#### Scenario: Title over the length limit

- **WHEN** se intenta guardar un objetivo con un título de 201 caracteres, ninguno de ellos espacio
- **THEN** la base lo rechaza y no crea la fila

#### Scenario: Description or measurement over the length limit

- **WHEN** se intenta guardar un objetivo con `description` o `measurement` de 2001 caracteres, ninguno de ellos espacio
- **THEN** la base lo rechaza y no crea la fila

### Requirement: Objective title is mandatory

La base de datos SHALL rechazar todo objetivo cuyo título falte, esté vacío o contenga solo espacios, tanto al crearlo como al modificarlo.

#### Scenario: Empty title

- **WHEN** se intenta guardar un objetivo con el título vacío
- **THEN** la base lo rechaza y no crea la fila

#### Scenario: Title with only spaces

- **WHEN** se intenta guardar un objetivo cuyo título son solo espacios
- **THEN** la base lo rechaza y no crea la fila

#### Scenario: Missing title

- **WHEN** se intenta guardar un objetivo sin título
- **THEN** la base lo rechaza y no crea la fila

#### Scenario: Blanking an existing title

- **WHEN** se intenta cambiar el título de un objetivo existente por uno de solo espacios
- **THEN** la base rechaza el cambio y el objetivo conserva su título

### Requirement: Objective belongs to an existing user

Cada objetivo SHALL pertenecer a exactamente una usuaria existente, y la base SHALL impedir borrar una usuaria que tenga objetivos.

#### Scenario: Unknown user

- **WHEN** se intenta guardar un objetivo con un `user_id` que no existe en `app_user`
- **THEN** la base lo rechaza

#### Scenario: Missing user

- **WHEN** se intenta guardar un objetivo sin `user_id`
- **THEN** la base lo rechaza

#### Scenario: Deleting a user with objectives

- **WHEN** se intenta borrar una usuaria que tiene al menos un objetivo
- **THEN** la base rechaza el borrado, y la usuaria y sus objetivos siguen presentes

### Requirement: Objective keys support per-user access

La tabla `objective` SHALL tener una restricción de unicidad sobre `(id, user_id)`, para que otras tablas puedan referenciar un objetivo junto con su dueña, y un índice sobre `user_id`.

#### Scenario: Composite key exists

- **WHEN** se consultan los índices de `objective` tras aplicar las migraciones
- **THEN** existe uno único sobre `(id, user_id)`, en ese orden

#### Scenario: User index exists

- **WHEN** se consultan los índices de `objective` tras aplicar las migraciones
- **THEN** existe uno sobre `user_id`
