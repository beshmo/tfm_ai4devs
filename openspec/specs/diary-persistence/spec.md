# diary-persistence Specification

## Purpose

Define cómo se guardan las tareas, competencias, entradas y elementos de cada usuaria y qué garantiza la base de datos sobre ellos (dueña, unicidad, estados, longitudes y borrados), sea cual sea el código que los escriba.

## Requirements

### Requirement: Task table

La base de datos SHALL tener una tabla `task` con `id` (uuid generado por la base), `user_id`, `number`, `title` (hasta 200 caracteres), `status` (`IN_PROGRESS`, `PAUSED` o `COMPLETED`; por defecto `IN_PROGRESS`), `completed_on` (fecha, opcional), `objective_id` (opcional), `outcome` y `evidence` (opcionales, hasta 4000 caracteres cada uno), `is_achievement` (por defecto, falso), `created_at` (por defecto, la actual) y `updated_at` (obligatorio, sin valor por defecto en la base).

#### Scenario: Task with only the mandatory data

- **WHEN** se guarda una tarea solo con usuaria, número, título y `updated_at`
- **THEN** la base la acepta con `id` y `created_at` generados, estado `IN_PROGRESS`, sin marca de logro y con `completed_on`, `objective_id`, `outcome` y `evidence` vacíos

#### Scenario: Unknown status

- **WHEN** se intenta guardar una tarea con un estado distinto de los tres admitidos
- **THEN** la base la rechaza

#### Scenario: Title length

- **WHEN** se guarda una tarea con un título de 200 caracteres y otra con uno de 201, ninguno de ellos espacio
- **THEN** la base acepta la primera sin recortar el título y rechaza la segunda

#### Scenario: Outcome or evidence over the length limit

- **WHEN** se intenta guardar una tarea con `outcome` o `evidence` de 4001 caracteres, ninguno de ellos espacio
- **THEN** la base la rechaza

#### Scenario: Blank title

- **WHEN** se intenta guardar una tarea con el título vacío o de solo espacios, o cambiar el de una existente por uno así
- **THEN** la base rechaza la operación

### Requirement: Task number is unique per user

El número de una tarea SHALL ser mayor que cero y no repetirse entre las tareas de una misma usuaria. Cada usuaria tiene su propia numeración.

#### Scenario: Repeated number for the same user

- **WHEN** se intenta guardar una segunda tarea con un número que ya usa otra tarea de la misma usuaria
- **THEN** la base la rechaza y la primera no cambia

#### Scenario: Same number for another user

- **WHEN** dos usuarias guardan cada una una tarea con el mismo número
- **THEN** la base acepta las dos

#### Scenario: Number zero

- **WHEN** se intenta guardar una tarea con el número 0
- **THEN** la base la rechaza

### Requirement: Completion date matches the status

Una tarea SHALL tener fecha de finalización si y solo si su estado es `COMPLETED`, tanto al crearla como al modificarla.

#### Scenario: Completed without date

- **WHEN** se intenta guardar una tarea `COMPLETED` sin `completed_on`
- **THEN** la base la rechaza

#### Scenario: Date without being completed

- **WHEN** se intenta guardar una tarea `IN_PROGRESS` o `PAUSED` con `completed_on`
- **THEN** la base la rechaza

#### Scenario: Reopening without clearing the date

- **WHEN** se intenta pasar una tarea `COMPLETED` a `IN_PROGRESS` sin vaciar `completed_on`
- **THEN** la base rechaza el cambio y la tarea conserva su estado y su fecha

#### Scenario: Completed with date

- **WHEN** se guarda una tarea `COMPLETED` con `completed_on`
- **THEN** la base la acepta

### Requirement: Task links only to an objective of its owner

Una tarea SHALL poder no tener objetivo; si lo tiene, SHALL ser un objetivo existente de la misma usuaria. La base SHALL impedir borrar un objetivo con tareas vinculadas, y cambiar su dueña SHALL NOT arrastrarlas a otra usuaria: la base rechaza el cambio.

#### Scenario: Task without objective

- **WHEN** se guarda una tarea sin objetivo
- **THEN** la base la acepta

#### Scenario: Own objective

- **WHEN** se guarda una tarea vinculada a un objetivo de su usuaria
- **THEN** la base la acepta

#### Scenario: Unknown objective

- **WHEN** se intenta guardar una tarea con un `objective_id` inexistente
- **THEN** la base la rechaza

#### Scenario: Objective of another user

- **WHEN** se intenta guardar una tarea vinculada a un objetivo de otra usuaria, o cambiar el objetivo de una existente por uno ajeno
- **THEN** la base rechaza la operación

#### Scenario: Deleting an objective with tasks

- **WHEN** se intenta borrar un objetivo con al menos una tarea vinculada
- **THEN** la base rechaza el borrado, y el objetivo y la tarea siguen presentes

#### Scenario: Changing the owner of an objective with tasks

- **WHEN** se intenta cambiar la dueña de un objetivo con una tarea vinculada que no tiene competencias ni entradas y cuyo número está libre en la otra usuaria
- **THEN** la base rechaza el cambio, y el objetivo y la tarea conservan su dueña

### Requirement: Skill is unique per user by its key

La base de datos SHALL tener una tabla `skill` con `id` (uuid generado por la base), `user_id`, `name` y `name_key` (obligatorios, hasta 60 caracteres) y `created_at` (por defecto, la actual). `name` SHALL NOT estar vacío ni ser solo espacios; `name_key` SHALL NOT estar vacía ni empezar o terminar por espacios, y SHALL NOT repetirse para una misma usuaria.

#### Scenario: Repeated key for the same user

- **WHEN** una usuaria con la competencia "Kubernetes" (clave `kubernetes`) intenta guardar otra con la misma clave
- **THEN** la base la rechaza

#### Scenario: Same key for another user

- **WHEN** dos usuarias guardan cada una una competencia con la misma clave
- **THEN** la base acepta las dos

#### Scenario: Blank name

- **WHEN** se intenta guardar una competencia con el nombre vacío o de solo espacios
- **THEN** la base la rechaza

#### Scenario: Key not normalized

- **WHEN** se intenta guardar una competencia con la clave vacía, o con espacios al principio o al final
- **THEN** la base la rechaza

#### Scenario: Name or key over the length limit

- **WHEN** se intenta guardar una competencia con `name` o `name_key` de 61 caracteres, ninguno de ellos espacio
- **THEN** la base la rechaza

### Requirement: Task skills belong to one user

La base de datos SHALL tener una tabla `task_skill` que vincula una tarea con una competencia de la misma usuaria, como mucho una vez, con una `position` obligatoria y no negativa. Borrar una tarea SHALL borrar sus vínculos, y una competencia vinculada SHALL NOT poder borrarse.

#### Scenario: Repeated pair

- **WHEN** se intenta vincular dos veces la misma competencia a la misma tarea
- **THEN** la base rechaza el segundo vínculo

#### Scenario: Negative position

- **WHEN** se intenta guardar un vínculo con `position` -1
- **THEN** la base lo rechaza, y con `position` 0 lo acepta

#### Scenario: Skill and task of different users

- **WHEN** se intenta vincular una tarea de una usuaria con una competencia de otra, con cualquiera de las dos como `user_id`
- **THEN** la base lo rechaza

#### Scenario: Deleting a task

- **WHEN** se borra una tarea con competencias y sin entradas
- **THEN** desaparecen la tarea y sus vínculos, y las competencias siguen presentes

#### Scenario: Deleting a skill in use

- **WHEN** se intenta borrar una competencia vinculada a una tarea
- **THEN** la base rechaza el borrado

### Requirement: One entry per user and date

La base de datos SHALL tener una tabla `entry` con `id` (uuid generado por la base), `user_id`, `entry_date` (fecha de calendario, obligatoria), `created_at` (por defecto, la actual) y `updated_at` (obligatorio, sin valor por defecto en la base), con una sola entrada por usuaria y fecha.

#### Scenario: Entry with only the mandatory data

- **WHEN** se guarda una entrada solo con usuaria, fecha y `updated_at`
- **THEN** la base la acepta con `id` y `created_at` generados y la misma fecha

#### Scenario: Same date twice for the same user

- **WHEN** una usuaria intenta guardar una segunda entrada en una fecha que ya tiene entrada
- **THEN** la base la rechaza

#### Scenario: Same date for another user

- **WHEN** dos usuarias guardan cada una una entrada en la misma fecha
- **THEN** la base acepta las dos

### Requirement: Entry items belong to one user

La base de datos SHALL tener una tabla `entry_item` con `id` (uuid generado por la base), `entry_id`, `task_id`, `user_id`, `position` (obligatoria y no negativa), `note` (por defecto, vacía), `status` (obligatorio, los mismos valores que en `task`) y las marcas `changed_objective`, `changed_skills`, `changed_outcome`, `changed_evidence` y `changed_achievement` (por defecto, falsas). La entrada y la tarea SHALL ser de la misma usuaria, y una tarea SHALL aparecer como mucho una vez por entrada.

#### Scenario: Item with only the mandatory data

- **WHEN** se guarda un elemento solo con entrada, tarea, usuaria, posición y estado
- **THEN** la base lo acepta con `id` generado, la nota vacía y las cinco marcas falsas

#### Scenario: Missing status

- **WHEN** se intenta guardar un elemento sin estado
- **THEN** la base lo rechaza

#### Scenario: Same task twice in an entry

- **WHEN** se intenta añadir a una entrada una tarea que ya está en ella
- **THEN** la base lo rechaza

#### Scenario: Negative position

- **WHEN** se intenta guardar un elemento con `position` -1
- **THEN** la base lo rechaza, y con `position` 0 lo acepta

#### Scenario: Entry and task of different users

- **WHEN** se intenta guardar un elemento que une la entrada de una usuaria con la tarea de otra, con cualquiera de las dos como `user_id`
- **THEN** la base lo rechaza

#### Scenario: Deleting a mentioned task

- **WHEN** se intenta borrar una tarea mencionada en alguna entrada
- **THEN** la base rechaza el borrado, y la tarea, sus vínculos con competencias y el elemento siguen presentes

#### Scenario: Deleting an entry

- **WHEN** se borra una entrada con elementos
- **THEN** desaparecen la entrada y sus elementos, y las tareas siguen presentes

### Requirement: Diary records belong to an existing user

Cada tarea, competencia y entrada SHALL pertenecer a una usuaria existente, y la base SHALL impedir borrar una usuaria que tenga alguna.

#### Scenario: Unknown or missing user

- **WHEN** se intenta guardar una tarea, una competencia o una entrada sin `user_id` o con uno que no existe
- **THEN** la base la rechaza

#### Scenario: Deleting a user with diary records

- **WHEN** se intenta borrar una usuaria que solo tiene una tarea, una competencia o una entrada
- **THEN** la base rechaza el borrado en los tres casos

### Requirement: Indexes support the diary queries

La base SHALL tener índices sobre `task (user_id, completed_on)`, `task (objective_id)`, `task_skill (skill_id)` y `entry_item (task_id)`, y unicidad sobre `(id, user_id)` en `task`, `skill` y `entry`.

#### Scenario: Indexes exist

- **WHEN** se consultan los índices tras aplicar las migraciones
- **THEN** existen los cuatro índices y los tres únicos, con sus columnas en ese orden
