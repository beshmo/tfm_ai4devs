# Spec Delta

## MODIFIED Requirements

### Requirement: Message duration and dismissal

Un mensaje de éxito SHALL desaparecer solo a los 5 segundos. Uno de error SHALL permanecer hasta que se cierre o lo sustituya otro. Los dos SHALL poder cerrarse con el ratón y con el teclado. Si el foco está en "Cerrar" cuando el mensaje desaparece, SHALL volver al control del que venía o, si no lo hay o ya no existe, pasar al contenido principal, de modo que siempre se vea dónde está.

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

- **GIVEN** la usuaria ha llegado a "Cerrar" con el teclado desde un campo
- **WHEN** lo pulsa
- **THEN** el mensaje desaparece y el foco vuelve a ese campo

#### Scenario: Previous control is gone

- **GIVEN** el foco está en "Cerrar" y el control del que venía ya no existe, o no venía de ninguno
- **WHEN** el mensaje se cierra
- **THEN** el foco pasa al contenido principal

#### Scenario: Success expires with the focus on its button

- **GIVEN** el foco está en "Cerrar" de un mensaje de éxito
- **WHEN** el mensaje desaparece solo
- **THEN** el foco vuelve al control del que venía

## ADDED Requirements

### Requirement: The message does not hide the focused control

Con un mensaje abierto, el control que recibe el foco al cerrarse un formulario SHALL quedar visible por encima del mensaje, también al final de la página. Lo mismo SHALL ocurrir con el control que ya tenía el foco en un formulario cuyo guardado falla.

#### Scenario: Form closed at the end of the page

- **WHEN** se cierra un formulario al final de la página con un mensaje abierto
- **THEN** el botón que recupera el foco queda por encima del mensaje

#### Scenario: Failed save with the button at the bottom

- **GIVEN** "Guardar" tiene el foco en la parte baja de la ventana
- **WHEN** el guardado falla
- **THEN** el botón queda por encima del mensaje

### Requirement: Focus after retrying a load

Si el foco está en "Reintentar" cuando el botón desaparece, SHALL pasar a la zona de los datos, que SHALL tener un nombre accesible y seguir ahí mientras cambia lo que muestra. Si el foco está en otro sitio, SHALL NOT moverse.

#### Scenario: Retry of a first load

- **WHEN** la usuaria pulsa "Reintentar" con el teclado tras fallar la primera carga
- **THEN** el foco pasa a la zona de los datos y sigue en ella cuando llegan, y el tabulador continúa por su contenido

#### Scenario: Retry of a reload

- **GIVEN** se ven los datos y el error de una recarga, con el foco en "Reintentar"
- **WHEN** el reintento termina bien
- **THEN** el foco pasa a la zona de los datos

#### Scenario: Focus elsewhere

- **GIVEN** la usuaria está escribiendo en un campo
- **WHEN** el error de carga desaparece
- **THEN** el foco sigue en el campo
