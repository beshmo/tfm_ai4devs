# Spec Delta

## ADDED Requirements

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

- **WHEN** se borra un objetivo sembrado y se vuelve a ejecutar el _seed_
- **THEN** el objetivo reaparece con el mismo `id` y sus valores iniciales, y los demás no cambian

## MODIFIED Requirements

### Requirement: Seed is idempotent

Ejecutar el _seed_ una o más veces sobre la misma base SHALL dejar las mismas filas, sin duplicados ni errores.

#### Scenario: Running the seed twice

- **WHEN** se ejecuta el _seed_ dos veces seguidas con las mismas contraseñas
- **THEN** `app_user` sigue con exactamente dos filas, con los mismos `id`, `username` y `created_at`

#### Scenario: Existing hash is not rewritten

- **WHEN** se ejecuta el _seed_ otra vez con la contraseña con la que se generó el hash guardado
- **THEN** el `password_hash` de cada usuaria no cambia

#### Scenario: Seed recovers a lost volume

- **WHEN** se vacían `objective` y `app_user` y se vuelve a ejecutar el _seed_
- **THEN** las dos usuarias reaparecen con los mismos `id` y `username`, y los objetivos sembrados con los mismos `id` y la misma dueña

#### Scenario: Password rotation

- **WHEN** se ejecuta el _seed_ con una contraseña distinta de la guardada para `demo`
- **THEN** el `password_hash` de `demo` pasa a verificar la nueva contraseña, y `demo2` no cambia
