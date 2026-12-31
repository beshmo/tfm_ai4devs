# task-management Specification

## Purpose

Define cómo la usuaria autenticada consulta sus tareas a través de la API: qué datos lleva cada una, cómo se calculan su última actividad y su número de entradas, en qué orden aparecen y cómo se protege que nadie vea las tareas de otra usuaria.

## Requirements

### Requirement: List tasks

`GET /api/tasks` SHALL responder `200` con `{"items": [...]}`, donde cada elemento cumple el esquema `Task` y lleva todos sus campos, sin ninguno más. SHALL incluir todas las tareas de la usuaria de la sesión, sea cual sea su estado. SHALL NOT exigir `X-Client-Date`.

#### Scenario: Tasks in every status

- **WHEN** una usuaria con tareas `IN_PROGRESS`, `PAUSED` y `COMPLETED` pide la lista sin `X-Client-Date`
- **THEN** la respuesta es `200` con todas ellas, cada una con su ID, título, marca de logro y estado

#### Scenario: User without tasks

- **WHEN** una usuaria sin tareas pide la lista
- **THEN** la respuesta es `200` con `{"items": []}`

### Requirement: Task detail fields

Cada tarea SHALL llevar `completedOn`, `objective`, `skills`, `outcome` y `evidence`. Un dato que la tarea no tiene SHALL ser `null`, y sin competencias `skills` SHALL ser una lista vacía. `objective` SHALL tener `id`, `title` y `archived`. `skills` SHALL llevar los nombres con su grafía guardada, en el orden en que se introdujeron en la tarea.

#### Scenario: Complete task

- **WHEN** se lista una tarea completada, con objetivo, competencias, resultado y evidencias
- **THEN** lleva la fecha de finalización guardada, el objetivo con `archived` `false` y los demás datos tal como están guardados

#### Scenario: Task with only the mandatory data

- **WHEN** se lista una tarea que solo tiene título y estado `IN_PROGRESS`
- **THEN** `completedOn`, `objective`, `outcome` y `evidence` son `null` y `skills` es `[]`

#### Scenario: Archived objective

- **WHEN** se lista una tarea vinculada a un objetivo archivado
- **THEN** la tarea conserva su objetivo, con `archived` `true`

#### Scenario: Skills in their order

- **WHEN** una tarea tiene "PostgreSQL" en primer lugar y "Automatización" en segundo
- **THEN** `skills` es `["PostgreSQL", "Automatización"]`, y no el orden alfabético

### Requirement: Task code format

El ID de una tarea (`code`) SHALL ser `T-` seguido de su número, completado con ceros a la izquierda hasta tres cifras y sin límite superior.

#### Scenario: Numbers of different lengths

- **WHEN** se listan las tareas con los números 3, 42, 999 y 1042
- **THEN** sus ID son `T-003`, `T-042`, `T-999` y `T-1042`

### Requirement: Last activity of a task

`lastActivityOn` SHALL ser la fecha de la entrada más reciente que menciona la tarea, sin depender del orden en que se guardaron las entradas ni de la zona horaria del servidor. Sin entradas SHALL ser `null`.

#### Scenario: Several entries

- **WHEN** T-003 aparece en entradas del 2026-03-01 y del 2026-03-22
- **THEN** su `lastActivityOn` es `2026-03-22`

#### Scenario: Older entry saved later

- **WHEN** la entrada del 2026-03-01 se guarda después que la del 2026-03-22
- **THEN** `lastActivityOn` de T-003 sigue siendo `2026-03-22`

#### Scenario: Server in another time zone

- **WHEN** el servidor funciona con una zona horaria por delante o por detrás de UTC
- **THEN** `lastActivityOn` y `completedOn` son las mismas fechas que se guardaron

#### Scenario: Task without entries

- **WHEN** ninguna entrada menciona la tarea
- **THEN** su `lastActivityOn` es `null`

### Requirement: Entry count of a task

`entryCount` SHALL ser el número de entradas que mencionan la tarea, y 0 si no hay ninguna.

#### Scenario: Tasks with a different number of entries

- **WHEN** una usuaria tiene una tarea en dos entradas, otra en una y otra en ninguna, y alguna entrada menciona varias tareas
- **THEN** sus `entryCount` son 2, 1 y 0

### Requirement: Task order by activity

La lista SHALL ir por `lastActivityOn` descendente y, a igual fecha, por número de tarea ascendente. Las tareas sin entradas SHALL ir después de todas las demás, por número de tarea ascendente. Los números SHALL compararse como números, no como texto.

#### Scenario: Most recent activity first

- **WHEN** T-001 tiene una entrada del 2026-03-18, T-002 una del 2026-03-20 y T-003 dos, del 2026-03-01 y del 2026-03-22
- **THEN** el orden es T-003, T-002, T-001

#### Scenario: Same last activity

- **WHEN** T-009 y T-005 tienen su última actividad el 2026-03-15
- **THEN** T-005 va antes que T-009

#### Scenario: Tasks without entries go last

- **WHEN** T-010 y T-008 no tienen entradas y otras tareas, como T-005 y T-009, sí
- **THEN** T-008 y T-010 van después de todas las que tienen entradas, y T-008 antes que T-010

#### Scenario: Codes with a different number of digits

- **WHEN** T-1000 y T-999 tienen la misma última actividad, o ninguna de las dos tiene entradas
- **THEN** T-999 va antes que T-1000

### Requirement: Query parameters have no effect on the task list

Mientras no existan la búsqueda y los filtros (S2), `GET /api/tasks` SHALL ignorar cualquier parámetro de la consulta, conocido o no, y responder la lista completa.

#### Scenario: Filter and unknown parameters

- **WHEN** se pide `/api/tasks?status=PAUSED&q=x&unknown=1` y hay tareas en otros estados
- **THEN** la respuesta es `200`, igual que la de `/api/tasks`

### Requirement: Tasks are isolated per user

La lista SHALL contener solo tareas, objetivos, competencias y actividad de la usuaria de la sesión, identificada solo por la sesión. Sin sesión, la respuesta SHALL ser `401` con `code` `UNAUTHENTICATED` y sin datos de ninguna tarea.

#### Scenario: Only the session user's tasks

- **WHEN** `demo` y `demo2` tienen tareas, también con los mismos números, y cada una pide la lista, incluso indicando el identificador de la otra en la consulta o en una cabecera
- **THEN** cada respuesta contiene solo las tareas de quien la pide

#### Scenario: Another user's entries do not change the activity

- **WHEN** `demo2` tiene una entrada nueva que menciona su T-001, y `demo` también tiene una T-001
- **THEN** la lista de `demo` no cambia, y la de `demo2` refleja la entrada nueva

#### Scenario: Without a session

- **WHEN** se pide la lista sin sesión
- **THEN** la respuesta es `401` `UNAUTHENTICATED` sin datos de ninguna tarea
