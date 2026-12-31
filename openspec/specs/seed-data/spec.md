# seed-data Specification

## Purpose

Define los datos semilla de las dos usuarias de prueba (`demo` y `demo2`), los objetivos ficticios que se les asignan y las tareas, competencias y entradas ficticias del diario: idempotentes, con contraseñas tomadas del entorno y guardadas solo como hash, sin pisar lo que las usuarias hayan cambiado ni devolver lo que hayan quitado, para poder regenerar la base y probar el acceso y el diario sin secretos en el repositorio.

## Requirements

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

- **WHEN** se vacían las tablas del diario, `objective` y `app_user` y se vuelve a ejecutar el _seed_
- **THEN** las dos usuarias reaparecen con los mismos `id` y `username`, y los objetivos, tareas, competencias, entradas y elementos sembrados con los mismos `id` y la misma dueña

#### Scenario: Password rotation

- **WHEN** se ejecuta el _seed_ con una contraseña distinta de la guardada para `demo`
- **THEN** el `password_hash` de `demo` pasa a verificar la nueva contraseña, y `demo2` no cambia

### Requirement: Fictional objectives are seeded

El _seed_ SHALL crear objetivos ficticios con `id` fijo, el mismo en cada entorno: dos para `demo`, uno con título, descripción y "Cómo se mide" y otro solo con título, y uno para `demo2`. Cada objetivo que el _seed_ cree SHALL pertenecer a la usuaria con ese `username`, sea cual sea su `id`. Los textos SHALL NOT contener información personal ni de ninguna empresa.

#### Scenario: Objectives on an empty database

- **WHEN** se ejecuta el _seed_ sobre una base migrada y vacía
- **THEN** `demo` tiene exactamente dos objetivos activos, uno completo y otro sin descripción ni "Cómo se mide", y `demo2` tiene exactamente uno, distinto de los de `demo`

#### Scenario: Objective identifiers are stable across environments

- **WHEN** se ejecuta el _seed_ sobre dos bases vacías distintas
- **THEN** los objetivos tienen los mismos `id` en ambas

#### Scenario: User row with a different identifier

- **WHEN** ya existe una usuaria `demo` con un `id` distinto del fijo y se ejecuta el _seed_
- **THEN** el _seed_ termina sin error y los objetivos de `demo` pertenecen al `id` que ya tenía esa usuaria

### Requirement: Seed preserves existing objectives

El _seed_ SHALL crear solo los objetivos sembrados que falten y SHALL NOT modificar ninguno que ya exista, tampoco su `updated_at`. Esta regla prevalece aunque la fila con un `id` sembrado pertenezca a otra usuaria: el _seed_ no la reasigna.

#### Scenario: Running the seed twice keeps objectives

- **WHEN** se ejecuta el _seed_ dos veces seguidas
- **THEN** `objective` tiene las mismas filas, con todos sus valores iguales, incluido `updated_at`

#### Scenario: Edited objective is respected

- **WHEN** se cambia el título, la descripción, "Cómo se mide" o el archivado de un objetivo sembrado y se vuelve a ejecutar el _seed_
- **THEN** el objetivo conserva los valores cambiados y su `updated_at`

#### Scenario: Objective created by a user is respected

- **WHEN** existe un objetivo que no es del _seed_ y se vuelve a ejecutar el _seed_
- **THEN** ese objetivo no cambia

#### Scenario: Seeded objective owned by another user is not reassigned

- **WHEN** la fila con el `id` de un objetivo sembrado pertenece a otra usuaria y se vuelve a ejecutar el _seed_
- **THEN** esa fila no cambia, tampoco su dueña

#### Scenario: Missing objective is recovered

- **WHEN** se desvinculan las tareas de un objetivo sembrado, se borra el objetivo y se vuelve a ejecutar el _seed_
- **THEN** el objetivo reaparece con el mismo `id` y sus valores iniciales, los demás no cambian y las tareas siguen sin vincular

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

### Requirement: Fictional diary data is seeded

El _seed_ SHALL crear, con `id` fijos e iguales en cada entorno: para `demo`, cinco tareas numeradas del 1 al 5 que cubran los tres estados, con al menos un logro y al menos una sin entradas, tres competencias y cuatro entradas en fechas distintas; para `demo2`, una tarea con el número 1 y una entrada. Cada fila SHALL pertenecer a la usuaria con ese `username`, sea cual sea su `id`. Los textos SHALL NOT contener información personal ni de ninguna empresa.

#### Scenario: Diary data on an empty database

- **WHEN** se ejecuta el _seed_ sobre una base migrada y vacía
- **THEN** cada usuaria tiene exactamente las tareas, competencias, entradas y elementos descritos, y ninguno de la otra

#### Scenario: Seeded data is coherent

- **WHEN** se ejecuta el _seed_ sobre una base migrada y vacía
- **THEN** el estado de cada tarea con entradas es el de su elemento más reciente, `completed_on` de cada tarea `COMPLETED` es la fecha de ese elemento, y toda competencia sembrada está vinculada a alguna tarea

#### Scenario: Diary identifiers are stable across environments

- **WHEN** se ejecuta el _seed_ sobre dos bases vacías distintas
- **THEN** las tareas, competencias, entradas y elementos tienen los mismos `id` en ambas

#### Scenario: Diary of a user row with a different identifier

- **WHEN** ya existe una usuaria `demo` con un `id` distinto del fijo y se ejecuta el _seed_
- **THEN** el _seed_ termina sin error y todos los datos de `demo` pertenecen al `id` que ya tenía

### Requirement: Seed preserves existing diary data

El _seed_ SHALL crear solo las tareas y entradas sembradas que falten y SHALL NOT modificar ninguna fila existente de tareas, competencias, vínculos, entradas o elementos. Los vínculos con competencias SHALL crearse solo junto con su tarea, y los elementos, solo junto con su entrada; una competencia sembrada SHALL crearse solo si la necesita una tarea que se está creando. Una tarea o una entrada y sus filas dependientes SHALL crearse enteras o no crearse.

#### Scenario: Running the seed twice keeps diary data

- **WHEN** se ejecuta el _seed_ dos veces seguidas
- **THEN** las cinco tablas tienen las mismas filas, con todos sus valores iguales, incluido `updated_at`

#### Scenario: Edited records are respected

- **WHEN** se editan una tarea, una entrada o un elemento sembrados y se vuelve a ejecutar el _seed_
- **THEN** conservan los valores editados, incluidos el estado, la fecha de finalización, el objetivo y `updated_at`

#### Scenario: Removed item stays removed

- **WHEN** se quita un elemento de una entrada sembrada y se vuelve a ejecutar el _seed_
- **THEN** el elemento no reaparece

#### Scenario: Removed skill stays removed

- **WHEN** se quita una competencia de una tarea sembrada, se borra esa competencia porque ya no la usa ninguna tarea y se vuelve a ejecutar el _seed_
- **THEN** no reaparecen ni el vínculo ni la competencia

#### Scenario: Records created by a user are respected

- **WHEN** existen una tarea, una competencia y una entrada que no son del _seed_ y se vuelve a ejecutar el _seed_
- **THEN** no cambian

#### Scenario: Missing entry is recovered

- **WHEN** se borra una entrada sembrada y se vuelve a ejecutar el _seed_
- **THEN** la entrada reaparece con el mismo `id` y sus elementos iniciales, y las tareas y las demás entradas no cambian

#### Scenario: Missing task is recovered

- **WHEN** se borra una tarea sembrada sin entradas y se vuelve a ejecutar el _seed_
- **THEN** la tarea reaparece con el mismo `id`, el mismo número y sus valores iniciales, y las demás no cambian

#### Scenario: Task is not left half created

- **WHEN** falta una tarea sembrada, otra competencia ocupa el `id` de una de las competencias que necesita, con otra clave, y se ejecuta el _seed_
- **THEN** el _seed_ falla sin crear la tarea ni sus vínculos, y tras borrar esa competencia la siguiente ejecución crea la tarea completa

### Requirement: Seed reuses rows that already use a natural key

Si una usuaria ya tiene, con otro `id`, una tarea con un número sembrado, una competencia con una clave sembrada o una entrada en una fecha sembrada, el _seed_ SHALL terminar sin error, SHALL NOT duplicar ni modificar esa fila, y SHALL usar su `id` real en las filas que cree y dependan de ella. Si un objetivo sembrado no pertenece a la dueña de la tarea que se crea, la tarea SHALL crearse sin objetivo.

#### Scenario: Task number already used

- **WHEN** `demo` ya tiene una tarea con el número 1 y otro `id`, sin entradas sembradas, y se ejecuta el _seed_
- **THEN** esa tarea no cambia ni recibe competencias, y los elementos sembrados de la tarea 1 apuntan a su `id`

#### Scenario: Skill key already used

- **WHEN** `demo` ya tiene una competencia con una clave sembrada, otro `id` y otra grafía, y se ejecuta el _seed_
- **THEN** la competencia conserva su `id` y su grafía, y los vínculos sembrados apuntan a su `id`

#### Scenario: Entry date already used

- **WHEN** `demo` ya tiene una entrada propia en una fecha sembrada y se ejecuta el _seed_
- **THEN** la entrada no cambia ni recibe elementos, y las demás entradas sembradas se crean

#### Scenario: Seeded objective owned by another user

- **WHEN** el objetivo sembrado de una tarea que falta pertenece a otra usuaria y se ejecuta el _seed_
- **THEN** el _seed_ termina sin error y la tarea se crea sin objetivo
