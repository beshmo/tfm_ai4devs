# objective-management Specification

## Purpose

Define cómo la usuaria autenticada da de alta, consulta y edita sus objetivos a través de la API, con sus contadores de tareas, qué valida el servidor y cómo se protege que nadie altere ni vea los objetivos de otra usuaria.

## Requirements

### Requirement: Create an objective

`POST /api/objectives` SHALL crear un objetivo activo de la usuaria de la sesión con `title` (obligatorio), `description` y `measurement` (opcionales), y responder `201` con el objetivo según el esquema `Objective` y la cabecera `Location: /api/objectives/{id}`. El título SHALL NOT tener que ser único.

#### Scenario: Complete objective

- **WHEN** `demo` envía un título, una descripción y "Cómo se mide" válidos
- **THEN** la respuesta es `201` con esos textos, `archived` `false` y un `id`, `Location` apunta a ese `id` y el objetivo queda guardado a nombre de `demo`

#### Scenario: Objective with only a title

- **WHEN** se envía solo `title`
- **THEN** la respuesta es `201` con `description` y `measurement` a `null`

#### Scenario: Repeated title

- **WHEN** la misma usuaria crea dos objetivos con el mismo título
- **THEN** las dos respuestas son `201`, con `id` distintos

### Requirement: Edit an objective

`PATCH /api/objectives/{id}` SHALL cambiar solo los campos presentes en el cuerpo (`title`, `description`, `measurement`) y responder `200` con el objetivo resultante. Un campo ausente SHALL conservar su valor y `null` en `description` o `measurement` SHALL borrarlo.

#### Scenario: Completing an objective created with only a title

- **WHEN** se envían `description` y `measurement` a un objetivo que solo tenía título
- **THEN** la respuesta es `200` con los dos textos y el título anterior

#### Scenario: Absent fields are kept

- **WHEN** se envía solo `title` a un objetivo con descripción y "Cómo se mide"
- **THEN** cambia el título y los otros dos textos se conservan

#### Scenario: Null clears an optional text

- **WHEN** se envía `{"description": null}`
- **THEN** la respuesta tiene `description` a `null` y los demás campos no cambian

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

### Requirement: Archived objectives can be edited

Editar un objetivo archivado SHALL funcionar igual que editar uno activo y SHALL NOT cambiar su archivado.

#### Scenario: Editing an archived objective

- **WHEN** se cambia el título de un objetivo archivado
- **THEN** la respuesta es `200` con el título nuevo y `archived` `true`

### Requirement: Objective title is validated

El título SHALL tener entre 1 y 200 caracteres tras recortar los espacios en blanco de los extremos, incluidos tabuladores y saltos de línea. Si no, la respuesta SHALL ser `400` con `code` `VALIDATION_FAILED`, un detalle con `path` `title` y sin guardar nada.

#### Scenario: Create without a title

- **WHEN** se envía un alta sin `title`, con `title` vacío o con `title` `null`
- **THEN** la respuesta es `400` `VALIDATION_FAILED` y no se crea ningún objetivo

#### Scenario: Create with a blank title

- **WHEN** se envía un alta cuyo título son solo espacios, tabuladores o saltos de línea
- **THEN** la respuesta es `400` `VALIDATION_FAILED` y no se crea ningún objetivo

#### Scenario: Edit with a blank title

- **WHEN** se envía una edición con un título en blanco y una descripción válida
- **THEN** la respuesta es `400` `VALIDATION_FAILED` y no cambia ningún campo del objetivo

### Requirement: Objective texts are trimmed

La API SHALL guardar y devolver los tres textos sin los espacios en blanco de los extremos y sin alterar los interiores. Un `description` o `measurement` vacío o de solo espacios en blanco SHALL guardarse y devolverse como `null`.

#### Scenario: Surrounding whitespace

- **WHEN** se crea un objetivo con el título `"  Mejorar  la API \n"`
- **THEN** se guarda y se devuelve `"Mejorar  la API"`

#### Scenario: Empty optional text on creation

- **WHEN** se crea un objetivo con `description` `""` y `measurement` de solo espacios
- **THEN** la respuesta es `201` con los dos a `null`

#### Scenario: Empty optional text on edition

- **WHEN** se edita con `description` `""` un objetivo que tenía descripción
- **THEN** la respuesta es `200` con `description` a `null`

### Requirement: Objective text limits

`title` SHALL admitir hasta 200 caracteres y `description` y `measurement` hasta 2000 cada uno, contados como caracteres Unicode (puntos de código) sobre el texto ya recortado, igual que la base de datos. Un texto más largo SHALL responder `400` con `code` `VALIDATION_FAILED`.

#### Scenario: Texts at the limit

- **WHEN** se envía un título de 200 caracteres y dos textos de 2000, incluidos emojis de un solo punto de código
- **THEN** la respuesta es `201` y los textos se guardan enteros

#### Scenario: Texts over the limit

- **WHEN** se envía un título de 201 caracteres, o una descripción o "Cómo se mide" de 2001
- **THEN** la respuesta es `400` `VALIDATION_FAILED`, con el campo en `details`, y no se guarda nada

### Requirement: Unstorable characters are rejected

Un texto con el carácter NUL (U+0000) o con un sustituto Unicode suelto SHALL responder `400` con `code` `VALIDATION_FAILED`, nunca `500`, y SHALL NOT guardar nada. Los saltos de línea y tabuladores interiores SHALL aceptarse.

#### Scenario: NUL or lone surrogate

- **WHEN** se envía un alta o una edición con `\u0000` o `\ud800` en cualquiera de los tres textos
- **THEN** la respuesta es `400` `VALIDATION_FAILED` y no se guarda nada

#### Scenario: Multi-line description

- **WHEN** se envía una descripción de varias líneas
- **THEN** se guarda y se devuelve con sus saltos de línea

### Requirement: Objective input is strict

El cuerpo SHALL ser un objeto JSON sin propiedades desconocidas; el de edición SHALL llevar al menos un campo. El `id` de la ruta SHALL ser un UUID. Si no, la respuesta SHALL ser `400` con `code` `VALIDATION_FAILED`, sin guardar nada y sin repetir en el error los valores recibidos.

#### Scenario: Unknown property

- **WHEN** se envía un alta o una edición con un campo válido y además `userId`, `id` o `archived`
- **THEN** la respuesta es `400` `VALIDATION_FAILED` y no se guarda nada

#### Scenario: Empty edition

- **WHEN** se envía una edición con `{}` o sin cuerpo
- **THEN** la respuesta es `400` `VALIDATION_FAILED`

#### Scenario: Malformed identifier

- **WHEN** se edita `/api/objectives/not-a-uuid` con un cuerpo válido
- **THEN** la respuesta es `400` `VALIDATION_FAILED` con un detalle cuyo `path` es `id`

#### Scenario: Badly encoded identifier

- **WHEN** se edita `/api/objectives/abc%ZZ`
- **THEN** se rechaza antes, como transporte (capacidad `client-date`): `400` `VALIDATION_FAILED` con un mensaje fijo y sin `details`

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
