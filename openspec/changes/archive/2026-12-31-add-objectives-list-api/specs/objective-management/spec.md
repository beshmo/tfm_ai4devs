# Spec Delta

## ADDED Requirements

### Requirement: List objectives

`GET /api/objectives` SHALL responder `200` con `{"items": [...]}`, donde cada elemento cumple el esquema `Objective`. SHALL incluir todos los objetivos de la usuaria de la sesión, activos y archivados, por orden de creación, el más antiguo primero. Si varios se crearon en el mismo instante, su orden SHALL ser siempre el mismo. SHALL NOT exigir `X-Client-Date`.

#### Scenario: Active and archived objectives, oldest first

- **WHEN** una usuaria con objetivos activos y archivados, creados en momentos distintos, pide la lista sin `X-Client-Date`
- **THEN** la respuesta es `200` con todos ellos del más antiguo al más reciente, y `archived` es `true` solo en los archivados

#### Scenario: Objectives created at the same instant

- **WHEN** varios objetivos tienen el mismo instante de creación y se pide la lista dos veces
- **THEN** las dos respuestas los devuelven en el mismo orden

#### Scenario: User without objectives

- **WHEN** una usuaria sin objetivos pide la lista
- **THEN** la respuesta es `200` con `{"items": []}`

## MODIFIED Requirements

### Requirement: Objectives are isolated per user

Listar, crear y editar SHALL afectar solo a los objetivos de la usuaria de la sesión, y los contadores SHALL contar solo tareas suyas. Editar un objetivo de otra usuaria SHALL responder `404` con `code` `NOT_FOUND`, con el mismo cuerpo que un `id` inexistente, y SHALL NOT cambiarlo.

#### Scenario: Editing another user's objective

- **WHEN** `demo` edita con un cuerpo válido un objetivo de `demo2`
- **THEN** la respuesta es `404` `NOT_FOUND` sin datos del objetivo, y este conserva todos sus valores, incluido `updated_at`

#### Scenario: Foreign and missing objectives are indistinguishable

- **WHEN** `demo` edita un objetivo de `demo2` y otro `id` que no existe
- **THEN** las dos respuestas tienen el mismo estado y el mismo cuerpo

#### Scenario: Creation belongs to the session user

- **WHEN** `demo` crea un objetivo indicando el identificador de `demo2` en la consulta o en una cabecera
- **THEN** el objetivo pertenece a `demo` y `demo2` conserva los que tenía

#### Scenario: Without a session

- **WHEN** se llama a crear o a editar sin sesión, con un cuerpo JSON inválido para su esquema y sin `X-Client-Date`
- **THEN** la respuesta es `401` `UNAUTHENTICATED` y no se guarda nada

#### Scenario: Listing without a session

- **WHEN** se pide la lista sin sesión
- **THEN** la respuesta es `401` `UNAUTHENTICATED` sin datos de ningún objetivo

#### Scenario: The list only has the session user's objectives

- **WHEN** `demo` y `demo2` tienen objetivos y cada una pide la lista, también indicando el identificador de la otra en la consulta o en una cabecera
- **THEN** cada respuesta contiene solo los objetivos de quien la pide

#### Scenario: Another user's tasks do not change the counters

- **WHEN** se añaden a `demo2` tareas vinculadas a un objetivo suyo
- **THEN** la lista de `demo` no cambia, y la de `demo2` refleja las tareas nuevas

### Requirement: Objective responses carry counters

Toda respuesta con un objetivo SHALL incluir `counts`, calculado sobre todas las tareas vinculadas y sin filtro de periodo: `tasks` es el total, `completed` las que están en estado `COMPLETED` y `achievements` las marcadas como logro, sea cual sea su estado.

#### Scenario: Objective without tasks

- **WHEN** se crea o se edita un objetivo sin tareas vinculadas
- **THEN** `counts` es `{"tasks": 0, "completed": 0, "achievements": 0}`

#### Scenario: Tasks in different states

- **WHEN** un objetivo tiene T-001 (`COMPLETED`, logro), T-002 (`IN_PROGRESS`, logro) y T-003 (`PAUSED`, sin marca de logro) y se pide la lista
- **THEN** sus `counts` son `{"tasks": 3, "completed": 1, "achievements": 2}`

#### Scenario: Counters ignore entry dates

- **WHEN** un objetivo tiene una tarea sin entradas y otras con entradas de fechas muy distintas
- **THEN** los contadores las incluyen todas, cada una una sola vez

#### Scenario: Only linked tasks count

- **WHEN** una usuaria tiene dos objetivos con tareas, otro sin ellas y tareas sin objetivo
- **THEN** cada objetivo de la lista cuenta solo sus tareas, el que no tiene ninguna lleva tres ceros y las tareas sin objetivo no cuentan en ninguno

#### Scenario: Editing an objective with tasks

- **WHEN** se edita un objetivo con tareas vinculadas
- **THEN** los `counts` de la respuesta son los mismos que da la lista
