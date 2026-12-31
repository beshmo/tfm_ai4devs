# web-feedback Specification

## Purpose

Define cómo informa la interfaz a la usuaria del resultado de sus acciones y del estado de carga de los datos: mensajes breves de éxito o error que se conservan al cambiar de pestaña y nunca cruzan sesiones, y la separación entre carga, error y estado vacío en las vistas de datos.

## Requirements

### Requirement: Action messages

La interfaz SHALL poder mostrar, en cualquier pestaña, un mensaje breve con el resultado de una acción, de éxito o de error. SHALL verse como mucho un mensaje a la vez: el más reciente sustituye al anterior. El mensaje SHALL conservarse al cambiar de pestaña, y SHALL mostrarse también si la acción termina cuando la usuaria ya está en otra.

#### Scenario: Successful save

- **WHEN** un guardado termina bien
- **THEN** se muestra su mensaje de éxito

#### Scenario: Failed save

- **WHEN** un guardado falla
- **THEN** se muestra un mensaje de error en español que empieza por "No se pudo guardar", sin el `message` de la API

#### Scenario: Retry after a failure

- **GIVEN** se ve el error de un guardado
- **WHEN** se repite y termina bien
- **THEN** se ve solo el mensaje de éxito

#### Scenario: Tab changed while saving

- **WHEN** la usuaria cambia de pestaña antes de que termine un guardado
- **THEN** al terminar se muestra su mensaje en la pestaña actual

### Requirement: Message duration and dismissal

Un mensaje de éxito SHALL desaparecer solo a los 5 segundos. Uno de error SHALL permanecer hasta que se cierre o lo sustituya otro. Los dos SHALL poder cerrarse con el ratón y con el teclado, sin que el foco se pierda.

#### Scenario: Success disappears

- **WHEN** pasan 5 segundos desde un mensaje de éxito
- **THEN** ya no se ve

#### Scenario: Error stays

- **WHEN** pasa un minuto desde un mensaje de error
- **THEN** se sigue viendo

#### Scenario: Consecutive successes

- **GIVEN** un mensaje de éxito se mostró hace 4 segundos
- **WHEN** llega otro
- **THEN** el segundo se ve durante sus 5 segundos completos

#### Scenario: Closed with the keyboard

- **WHEN** la usuaria pulsa "Cerrar" en el mensaje con el teclado
- **THEN** el mensaje desaparece y el foco sigue en la zona de mensajes, desde donde el tabulador continúa hacia el contenido

### Requirement: Messages are announced

Los mensajes SHALL anunciarse a las tecnologías de apoyo sin mover el foco: los de éxito como estado y los de error como alerta. Las zonas donde se anuncian SHALL existir antes del mensaje, y un mensaje con el mismo texto que el anterior SHALL anunciarse de nuevo.

#### Scenario: Announced without moving the focus

- **WHEN** aparece un mensaje de éxito o de error
- **THEN** su texto está en la zona de estado o en la de alerta, respectivamente, y el foco no cambia

#### Scenario: Same message twice

- **WHEN** dos guardados seguidos muestran el mismo texto
- **THEN** el segundo se vuelve a insertar en su zona y su duración empieza de cero

### Requirement: Messages belong to their session

Un mensaje SHALL NOT verse fuera de la sesión en la que se inició su acción, ni en la pantalla de acceso ni en una sesión posterior.

#### Scenario: Session ends with a message on screen

- **GIVEN** se ve un mensaje
- **WHEN** la sesión termina, por cierre o por un `401`, y se inicia otra
- **THEN** el mensaje no se ve en la pantalla de acceso ni en la sesión nueva

#### Scenario: Late answer

- **GIVEN** un guardado sigue pendiente cuando termina la sesión
- **WHEN** su respuesta llega en la sesión siguiente
- **THEN** no se muestra ningún mensaje

### Requirement: Loading, error and empty are distinct

Una vista de datos SHALL mostrar un mensaje de carga hasta que llegue la primera respuesta, un mensaje de error de carga si falla, y su estado vacío solo si la última carga terminó bien y no hay elementos. Una carga fallida SHALL mostrarse sin reintentos automáticos previos, también sin conexión, y SHALL ofrecer "Reintentar".

#### Scenario: Delayed answer

- **WHEN** la respuesta de los datos se retrasa
- **THEN** se ve "Cargando…" y ni el estado vacío ni una lista

#### Scenario: Storage down

- **WHEN** la primera carga falla con un `500` o por red
- **THEN** se ve un mensaje de error de carga con "Reintentar", y ni el estado vacío ni una lista

#### Scenario: Browser offline

- **WHEN** se piden los datos con el navegador sin conexión
- **THEN** se ve el error de carga y no una carga indefinida

#### Scenario: Network comes back

- **GIVEN** se ve el error de una carga hecha sin conexión
- **WHEN** el navegador recupera la red
- **THEN** los datos se vuelven a pedir y se muestran sin pulsar nada

#### Scenario: Empty previous answer while loading

- **GIVEN** una vista que mantiene la respuesta anterior mientras pide otra, y esa respuesta estaba vacía
- **WHEN** la nueva respuesta se retrasa
- **THEN** se ve "Cargando…" y no el estado vacío

#### Scenario: Retry

- **WHEN** la usuaria pulsa "Reintentar" y la carga termina bien
- **THEN** desaparece el error y se ven los datos o, si no hay, el estado vacío

#### Scenario: Empty answer

- **WHEN** la respuesta llega sin elementos
- **THEN** se ve el estado vacío, sin mensaje de carga ni de error

### Requirement: Failed reload keeps the data

Si falla la recarga de unos datos que ya se ven, la vista SHALL conservarlos, con lo que la usuaria tuviera escrito en ella, y SHALL mostrar además el error de carga. Si los datos anteriores estaban vacíos, SHALL mostrar solo el error.

#### Scenario: Reload fails with data

- **GIVEN** se ve una lista con elementos y un campo a medio escribir
- **WHEN** falla una recarga
- **THEN** se ven el error con "Reintentar", la misma lista y lo escrito

#### Scenario: Reload fails after an empty answer

- **GIVEN** se ve el estado vacío
- **WHEN** falla una recarga
- **THEN** se ve solo el error de carga

#### Scenario: Retry in progress

- **GIVEN** se ven los datos y el error de una recarga
- **WHEN** la usuaria pulsa "Reintentar" y la respuesta no ha llegado
- **THEN** el botón se marca como no disponible (`aria-disabled`) y conserva el foco

#### Scenario: Retry fails again

- **WHEN** ese reintento también falla
- **THEN** el error se vuelve a anunciar, el foco sigue en "Reintentar" y los datos conservan lo escrito
