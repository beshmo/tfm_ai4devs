# objectives-tab Specification

## Purpose

Define cómo la usuaria consulta, da de alta y edita sus objetivos en la pestaña Objetivos, qué le dice la interfaz cuando algo falla y cómo se conserva lo que ha escrito.

## Requirements

### Requirement: Create an objective from the tab

"+ Nuevo objetivo" SHALL abrir en la propia pestaña un formulario con título, descripción y "Cómo se mide". SHALL estar disponible también durante la carga, con error de carga y en el estado vacío. Al guardar, SHALL mostrarse un mensaje de éxito y el objetivo SHALL aparecer como tarjeta.

#### Scenario: Complete objective

- **WHEN** la usuaria rellena los tres campos y pulsa "Guardar"
- **THEN** se ve "Objetivo guardado.", el formulario se cierra y hay una tarjeta con los tres textos

#### Scenario: Only a title

- **WHEN** guarda solo con título
- **THEN** el objetivo aparece como tarjeta sin descripción ni "Cómo se mide"

#### Scenario: First objective

- **GIVEN** se ve el estado vacío
- **WHEN** crea un objetivo
- **THEN** la tarjeta sustituye al estado vacío

#### Scenario: Saved while the list is still loading

- **GIVEN** la primera carga de la lista sigue pendiente
- **WHEN** crea un objetivo y la respuesta de aquella carga, anterior al alta, llega después
- **THEN** la lista muestra el objetivo nuevo

### Requirement: Edit an objective from its card

"Editar" SHALL abrir en el lugar de la tarjeta el mismo formulario con los valores actuales. SHALL enviarse solo lo que la usuaria ha cambiado, y un texto opcional vaciado SHALL borrarse. Guardar sin cambios SHALL cerrar el formulario sin enviar nada.

#### Scenario: Completing an objective created with only a title

- **WHEN** añade descripción y "Cómo se mide" a un objetivo que solo tenía título y guarda
- **THEN** se ve el mensaje de éxito y la tarjeta muestra los tres textos

#### Scenario: Changing the title

- **WHEN** cambia solo el título
- **THEN** la petición lleva solo el título y la tarjeta conserva los otros dos textos

#### Scenario: Clearing an optional text

- **WHEN** borra la descripción y guarda
- **THEN** la petición lleva la descripción como nula y la tarjeta deja de mostrarla

#### Scenario: Nothing changed

- **WHEN** pulsa "Guardar" sin haber cambiado nada
- **THEN** el formulario se cierra y no se envía ninguna petición

#### Scenario: Back to the original after a failed save

- **GIVEN** falló un guardado que cambiaba el título
- **WHEN** la usuaria vuelve a escribir el título original y guarda
- **THEN** la petición lleva ese título

### Requirement: Objective form validation

Antes de enviar, el formulario SHALL aplicar los límites de la API: título obligatorio de hasta 200 caracteres y los otros textos de hasta 2000, sobre el texto recortado. Un campo no válido SHALL mostrar su error en español, asociado al campo y anunciado, el foco SHALL ir al primero y SHALL NOT enviarse nada.

#### Scenario: Missing title

- **WHEN** se guarda, en un alta o en una edición, con el título vacío o de solo espacios
- **THEN** se ve "Escribe un título.", el foco está en el título, marcado como no válido, y no se envía ninguna petición

#### Scenario: Texts over the limit

- **WHEN** el título tiene 201 caracteres, o uno de los otros textos 2001
- **THEN** se ve el error de longitud de ese campo, lo escrito no se recorta y no se envía nada

#### Scenario: Texts at the limit

- **WHEN** el título tiene 200 emojis de un solo punto de código
- **THEN** se guarda sin error

#### Scenario: Same error again

- **WHEN** se envía dos veces seguidas con el mismo error de campo
- **THEN** el error se vuelve a anunciar

#### Scenario: Unsupported characters

- **WHEN** un campo contiene el carácter NUL o un sustituto Unicode suelto
- **THEN** se ve su error y no se envía nada

### Requirement: Failed objective save

Si un guardado falla, SHALL verse un mensaje que empiece por "No se pudo guardar", con el motivo si se conoce y nunca el `message` de la API, y el formulario SHALL seguir abierto con lo escrito. El formulario SHALL mostrar también ese texto, sin volver a anunciarlo, hasta que se envíe de nuevo.

#### Scenario: Server or network failure

- **WHEN** el guardado recibe un `500` o falla por red
- **THEN** se ve "No se pudo guardar." y el formulario conserva lo escrito y puede volver a enviarse

#### Scenario: Another form saves after a failure

- **GIVEN** falló el guardado de una edición
- **WHEN** otro formulario se guarda bien y su mensaje sustituye al del fallo
- **THEN** el formulario que falló sigue mostrando el motivo

#### Scenario: Wrong device date

- **WHEN** la API responde `CLIENT_DATE_INVALID`
- **THEN** el mensaje dice que la fecha del dispositivo no es correcta

#### Scenario: Fields rejected by the server

- **WHEN** la API responde `VALIDATION_FAILED` con el campo `title` en `details`
- **THEN** el título queda marcado con un error en español y el mensaje pide revisar los campos marcados

#### Scenario: Objective no longer exists

- **WHEN** editar un objetivo responde `404`
- **THEN** el mensaje dice que ese objetivo ya no existe, la tarjeta desaparece al recargarse la lista y el foco pasa al título de la pestaña

### Requirement: The list is reloaded after every save

La lista SHALL volver a pedirse al terminar cada alta o edición, también si falla, porque el cambio puede haberse guardado. El formulario SHALL NOT cerrarse hasta que termine esa recarga, de modo que la tarjeta no muestre los valores anteriores.

#### Scenario: Edition saved but answered with an error

- **WHEN** una edición recibe un `500` y el cambio se había guardado
- **THEN** la lista se vuelve a pedir y, al cancelar la edición, la tarjeta muestra el valor guardado

#### Scenario: Slow reload

- **WHEN** una edición termina bien y la recarga se retrasa
- **THEN** se ve ya el mensaje de éxito, el formulario sigue como guardando y no se ve la tarjeta con el valor anterior

#### Scenario: Reload fails after a successful save

- **WHEN** el guardado termina bien y la recarga falla
- **THEN** el formulario se cierra y se ven el mensaje de éxito y el error de carga con "Reintentar"

### Requirement: Written text is kept

Lo escrito en un formulario SHALL conservarse mientras siga abierto, aunque la lista se recargue o falle. SHALL poder haber varios abiertos a la vez. "Cancelar" SHALL descartarlo sin guardar.

#### Scenario: Reload while editing

- **GIVEN** hay una edición a medio escribir
- **WHEN** la lista se recarga, bien o con error
- **THEN** el formulario sigue abierto con lo escrito

#### Scenario: Two forms open

- **GIVEN** hay un alta y una edición a medio escribir
- **WHEN** se guarda una
- **THEN** la otra sigue abierta con lo escrito

#### Scenario: Cancel

- **WHEN** la usuaria cambia un campo y pulsa "Cancelar"
- **THEN** no se envía nada, se ve la tarjeta sin cambios y al volver a editar aparecen los valores guardados

### Requirement: One request per save

Mientras un guardado está pendiente, el formulario SHALL indicarlo y SHALL NOT enviar otra petición ni admitir cambios. Si la usuaria cambia de pestaña, el guardado SHALL seguir y su mensaje SHALL verse en la pestaña actual.

#### Scenario: Pressed twice

- **WHEN** se envía dos veces seguidas, con el botón o con Intro
- **THEN** sale una sola petición y el botón dice "Guardando…" y está marcado como no disponible, sin perder el foco

#### Scenario: Tab changed while saving

- **WHEN** la usuaria pasa a otra pestaña antes de que termine y después vuelve a Objetivos
- **THEN** el mensaje aparece en la otra pestaña y, al volver, la lista se pide de nuevo

### Requirement: Keyboard use of the objective form

El alta y la edición SHALL poder completarse solo con el teclado. Abrir un formulario SHALL llevar el foco al título, y cerrarlo SHALL devolverlo al botón que lo abrió, salvo que la usuaria ya lo hubiera llevado fuera del formulario.

#### Scenario: Create with the keyboard

- **WHEN** abre el alta con Intro, escribe el título, recorre los campos con Tab y guarda con Intro desde "Guardar"
- **THEN** el objetivo se crea y el foco queda en "+ Nuevo objetivo"

#### Scenario: Enter key

- **WHEN** pulsa Intro en el título
- **THEN** se guarda; en la descripción y en "Cómo se mide" solo añade un salto de línea

#### Scenario: Save or cancel an edition

- **WHEN** termina una edición, guardando o cancelando, con el foco en el formulario
- **THEN** el foco queda en "Editar" de esa tarjeta

#### Scenario: Focus already elsewhere

- **WHEN** un guardado termina con el foco en otro formulario
- **THEN** el foco no se mueve

### Requirement: Objective card

Cada objetivo SHALL mostrarse, en el orden de la API, como un elemento de una lista con su título como encabezado, su descripción, "Cómo se mide" y los contadores de tareas, completadas y logros. Los textos opcionales ausentes SHALL NOT dejar su etiqueta. Un objetivo archivado SHALL llevar la marca "Archivado".

#### Scenario: Three counters

- **WHEN** un objetivo tiene 3 tareas, 1 completada y 2 logros
- **THEN** su tarjeta muestra "3 tareas · 1 completada · 2 logros"

#### Scenario: Singular and zero

- **WHEN** los contadores son 1, 0 y 1
- **THEN** la tarjeta muestra "1 tarea · 0 completadas · 1 logro"

#### Scenario: Only a title

- **WHEN** un objetivo no tiene descripción ni "Cómo se mide"
- **THEN** la tarjeta muestra el título y los contadores, sin la etiqueta "Cómo se mide"

#### Scenario: Text with markup and line breaks

- **WHEN** una descripción contiene `<img src=x onerror=alert(1)>` y varias líneas
- **THEN** se ve como texto literal, con sus saltos de línea

#### Scenario: Archived objective

- **WHEN** la API devuelve un objetivo archivado
- **THEN** su tarjeta lleva la marca "Archivado"

### Requirement: Objectives loading, error and empty states

La pestaña SHALL mostrar el mensaje de carga hasta la primera respuesta, el error de carga si falla y, solo si la API responde sin ningún objetivo, un estado vacío que diga que los objetivos agrupan las tareas en el "Detalle por objetivo" del informe.

#### Scenario: User without objectives

- **WHEN** la respuesta llega sin objetivos
- **THEN** se ve un texto que menciona el "Detalle por objetivo" del informe

#### Scenario: Delayed answer

- **WHEN** la respuesta se retrasa
- **THEN** se ve "Cargando…" y no el estado vacío

#### Scenario: Storage down

- **WHEN** la carga recibe un `500`, falla por red o recibe una respuesta que no cumple el contrato
- **THEN** se ve el error de carga con "Reintentar" y no el estado vacío

### Requirement: Objectives stay in their session

La pestaña SHALL NOT mostrar ni conservar objetivos de una sesión anterior, tampoco si la respuesta de un guardado llega cuando ya hay otra sesión.

#### Scenario: Late answer of a save

- **GIVEN** un guardado de `demo` sigue pendiente cuando termina su sesión
- **WHEN** su respuesta llega con la sesión de `demo2` iniciada
- **THEN** no se ve ningún mensaje y `demo2` ve solo sus objetivos
