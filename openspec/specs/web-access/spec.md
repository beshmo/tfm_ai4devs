# web-access Specification

## Purpose

Define cómo entra y sale la usuaria del diario desde el navegador: la pantalla de acceso, la comprobación de sesión al arrancar y la vuelta al acceso al cerrar o perder la sesión, sin dejar datos a la vista.

## Requirements

### Requirement: Session check on startup

Al abrir la aplicación, la interfaz SHALL consultar la sesión actual antes de mostrar la pantalla de acceso o el marco de pestañas, y SHALL mostrar mientras tanto un aviso de carga.

#### Scenario: Live session

- **WHEN** se abre la aplicación y la API responde que hay sesión
- **THEN** se muestra el marco con las cuatro pestañas, sin pasar por la pantalla de acceso

#### Scenario: No session

- **WHEN** se abre la aplicación y la API responde `401`
- **THEN** se muestra la pantalla de acceso, sin mensaje de error ni de sesión caducada

#### Scenario: Pending check

- **WHEN** la respuesta de la comprobación aún no ha llegado
- **THEN** se muestra un aviso de carga y no aparecen ni la pantalla de acceso ni las pestañas

### Requirement: Startup failure is not a missing session

Si la comprobación inicial falla por red, por un error del servidor o por una respuesta que no se entiende, la interfaz SHALL mostrar un error de conexión con una acción para reintentar, y SHALL NOT mostrar la pantalla de acceso ni las pestañas. Al reintentar, el foco del teclado SHALL NOT perderse.

#### Scenario: Server error

- **WHEN** la comprobación inicial recibe `500` o `502`
- **THEN** se muestra el error con "Reintentar" y no hay formulario de acceso ni pestañas

#### Scenario: Network failure

- **WHEN** la comprobación inicial no obtiene respuesta
- **THEN** se muestra el mismo error con "Reintentar"

#### Scenario: Successful retry

- **GIVEN** se muestra el error de conexión
- **WHEN** la usuaria pulsa "Reintentar" y la API ya responde
- **THEN** se muestra el marco o la pantalla de acceso, según haya sesión o no

#### Scenario: Focus after a retry

- **GIVEN** se muestra el error de conexión
- **WHEN** la usuaria pulsa "Reintentar" con el teclado
- **THEN** el foco pasa al contenido principal mientras se comprueba y, al terminar, está en el contenido principal del marco o en el campo de usuario del acceso

### Requirement: Login leads to the diary

Con credenciales correctas, la interfaz SHALL abrir la pestaña Diario con la navegación de las cuatro pestañas, sea cual sea la dirección desde la que se inició sesión.

#### Scenario: Seed user logs in

- **WHEN** la usuaria envía credenciales correctas en la pantalla de acceso
- **THEN** ve la pestaña Diario como pestaña actual y las pestañas Diario, Tareas, Objetivos e Informe

#### Scenario: Login from another address

- **GIVEN** sin sesión, se abre la dirección de la pestaña Tareas y aparece la pantalla de acceso
- **WHEN** la usuaria inicia sesión
- **THEN** llega a la pestaña Diario

### Requirement: Rejected credentials message

Ante credenciales rechazadas, la interfaz SHALL permanecer en la pantalla de acceso con un único mensaje de error en español que no indica si el usuario existe, y SHALL NOT mostrar datos ni tratarlo como pérdida de sesión.

#### Scenario: Wrong password and unknown user look the same

- **WHEN** se intenta entrar con una contraseña incorrecta y, aparte, con un usuario inexistente
- **THEN** en los dos casos se muestra exactamente el mismo mensaje y no aparece ninguna pestaña

#### Scenario: Not a lost session

- **WHEN** el acceso se rechaza por credenciales
- **THEN** no se muestra el aviso de sesión caducada

#### Scenario: Retry after a rejection

- **WHEN** el acceso se rechaza por credenciales
- **THEN** el usuario escrito se conserva, la contraseña queda vacía y con el foco, y se puede volver a enviar

#### Scenario: Previous message is dropped on submission

- **GIVEN** se muestra el aviso de sesión caducada o un error general de un intento anterior
- **WHEN** la usuaria envía el formulario
- **THEN** ese mensaje desaparece desde ese momento, haya petición en curso o un campo incorrecto

### Requirement: Lockout message

Cuando la API bloquea el acceso por demasiados intentos, la interfaz SHALL decirlo con un mensaje distinto al de credenciales incorrectas, con el tiempo de espera aproximado si la API lo indica, y SHALL permitir intentarlo con otro usuario.

#### Scenario: Lockout with waiting time

- **WHEN** el acceso responde `429` con `Retry-After: 900`
- **THEN** el mensaje indica que hay demasiados intentos y que se pruebe dentro de 15 minutos

#### Scenario: Partial minutes are rounded up

- **WHEN** el acceso responde `429` con `Retry-After: 601`
- **THEN** el mensaje indica 11 minutos

#### Scenario: Wait shorter than a minute

- **WHEN** el acceso responde `429` con `Retry-After: 1`
- **THEN** el mensaje pide esperar unos segundos, sin hablar de minutos

#### Scenario: Missing waiting time

- **WHEN** el acceso responde `429` sin un `Retry-After` válido
- **THEN** el mensaje pide esperar unos minutos, sin inventar una cifra

#### Scenario: Another user can still try

- **GIVEN** se muestra el mensaje de bloqueo
- **WHEN** la usuaria escribe otro usuario y envía el formulario
- **THEN** la petición se envía

### Requirement: Login failure other than credentials

Si el inicio de sesión falla por red o por un error del servidor, la interfaz SHALL mostrar un mensaje propio, distinto del de credenciales y del de bloqueo, y SHALL conservar lo escrito para reintentar.

#### Scenario: Server or network failure

- **WHEN** el envío del acceso recibe `500` o no obtiene respuesta
- **THEN** se muestra que no se ha podido iniciar sesión, sin mencionar credenciales, y el usuario y la contraseña siguen escritos

### Requirement: Login form validation

La interfaz SHALL comprobar el usuario y la contraseña con las mismas reglas que la API antes de enviarlos, y SHALL señalar en español cada campo incorrecto sin hacer la petición.

#### Scenario: Empty fields

- **WHEN** se envía el formulario con un campo vacío
- **THEN** se muestra el error junto a ese campo, el foco va al primer campo con error y no se envía ninguna petición

#### Scenario: Values the API would reject

- **WHEN** se envía un usuario de 61 caracteres
- **THEN** se señala el campo de usuario y no se envía ninguna petición

#### Scenario: Repeated submission

- **WHEN** se envía el formulario otra vez mientras la petición anterior está en curso
- **THEN** solo se hace una petición

### Requirement: No sign-up, recovery or external providers

La pantalla de acceso SHALL contener solo el formulario de usuario y contraseña, sin enlaces ni formularios de registro, de recuperación de contraseña ni de proveedores externos.

#### Scenario: Login screen content

- **WHEN** se muestra la pantalla de acceso
- **THEN** no hay ningún enlace, hay un solo formulario y su único botón es el de entrar

### Requirement: Accessible login form

El formulario de acceso SHALL poder usarse solo con teclado, con cada campo asociado a su etiqueta visible, y SHALL anunciar los errores a los lectores de pantalla.

#### Scenario: Keyboard only

- **WHEN** la usuaria escribe el usuario, pasa a la contraseña con Tab, la escribe y pulsa Intro
- **THEN** se inicia sesión sin usar el ratón

#### Scenario: Initial focus

- **WHEN** aparece la pantalla de acceso
- **THEN** el foco está en el campo de usuario

#### Scenario: Errors are announced

- **WHEN** el acceso se rechaza
- **THEN** el mensaje está en una región de alerta; y un error de campo queda asociado a su campo, marcado como no válido

#### Scenario: Field error with the field already focused

- **GIVEN** el foco está en la contraseña, vacía
- **WHEN** se envía el formulario con Intro
- **THEN** el error del campo se anuncia en una región de alerta

#### Scenario: Focus after login

- **WHEN** el inicio de sesión termina bien
- **THEN** el foco pasa al contenido principal del marco

### Requirement: Logout returns to the login screen

Al cerrar sesión, la interfaz SHALL pedir el cierre a la API y, cuando se confirme o la API responda que ya no había sesión, SHALL volver a la pantalla de acceso.

#### Scenario: Successful logout

- **WHEN** la usuaria pulsa "Cerrar sesión" y la API responde `204`
- **THEN** ve la pantalla de acceso, sin aviso de sesión caducada

#### Scenario: Session already gone

- **WHEN** la usuaria pulsa "Cerrar sesión" y la API responde `401`
- **THEN** ve la pantalla de acceso, sin aviso de sesión caducada ni de error

### Requirement: Failed logout is reported

Si el cierre de sesión falla por red o por un error del servidor, la interfaz SHALL mantener a la usuaria en el marco, SHALL decir que no se ha podido cerrar la sesión y SHALL permitir reintentar; SHALL NOT aparentar que la sesión está cerrada.

#### Scenario: Server error on logout

- **WHEN** la usuaria pulsa "Cerrar sesión" y la API responde `500` o no responde
- **THEN** sigue en la misma pestaña, ve un mensaje de error anunciado y "Cerrar sesión" sigue disponible

#### Scenario: Retry succeeds

- **GIVEN** un cierre de sesión ha fallado
- **WHEN** la usuaria pulsa "Cerrar sesión" otra vez y la API responde `204`
- **THEN** ve la pantalla de acceso

### Requirement: Session loss returns to the login screen

Cuando cualquier operación recibe `401` con el marco abierto, la interfaz SHALL volver a la pantalla de acceso y SHALL pedir que se inicie sesión de nuevo, explicando que la sesión ha caducado.

#### Scenario: Expired session

- **GIVEN** la usuaria está en cualquier pestaña
- **WHEN** una petición recibe `401`
- **THEN** desaparecen las pestañas y su contenido, y aparece la pantalla de acceso con el aviso de sesión caducada

#### Scenario: Several requests fail at once

- **WHEN** varias peticiones reciben `401` a la vez
- **THEN** se muestra una sola pantalla de acceso con un solo aviso

#### Scenario: Late answer to a logout of a lost session

- **GIVEN** un cierre de sesión está en curso, la sesión se pierde y se inicia otra
- **WHEN** llega la respuesta de aquel cierre
- **THEN** la sesión nueva sigue abierta, con sus datos y sin mensajes de error

### Requirement: No data from a previous session

Al cerrar o perder la sesión, la interfaz SHALL eliminar los datos del servidor guardados en memoria, de modo que quien entre después nunca vea datos de la sesión anterior.

#### Scenario: Another user logs in after logout

- **GIVEN** `demo` ha cargado datos y ha cerrado sesión
- **WHEN** `demo2` inicia sesión sin recargar la página
- **THEN** no queda ningún dato de `demo` guardado ni visible

#### Scenario: Late response from the previous session

- **GIVEN** `demo` cierra sesión con una consulta en curso
- **WHEN** la respuesta de esa consulta llega después del cierre
- **THEN** sus datos no quedan guardados ni se muestran

#### Scenario: Failed logout keeps the data

- **WHEN** el cierre de sesión falla con `500`
- **THEN** los datos cargados siguen disponibles
