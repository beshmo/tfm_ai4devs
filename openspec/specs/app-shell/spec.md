# app-shell Specification

## Purpose

Define el marco común de la aplicación con sesión iniciada: la navegación entre las cuatro pestañas, sus direcciones y las acciones presentes en todas ellas.

## Requirements

### Requirement: Four tabs

Con sesión iniciada, la interfaz SHALL mostrar en este orden las pestañas Diario, Tareas, Objetivos e Informe, y SHALL indicar cuál es la actual también a las tecnologías de apoyo.

#### Scenario: Navigation is visible

- **WHEN** se abre la aplicación con sesión
- **THEN** la navegación muestra exactamente las cuatro pestañas, en ese orden, y solo una está marcada como actual

#### Scenario: Changing tab

- **WHEN** la usuaria elige otra pestaña, con el ratón o con el teclado
- **THEN** esa pestaña pasa a ser la actual, se muestra su contenido y no se recarga la página

### Requirement: Each tab has its own address

Cada pestaña SHALL tener una dirección propia, que permita recargar, usar atrás y adelante del navegador y abrirla directamente. La raíz y las direcciones desconocidas SHALL llevar a Diario.

#### Scenario: Direct address

- **WHEN** con sesión se abre `/tasks`
- **THEN** la pestaña actual es Tareas

#### Scenario: Browser back

- **GIVEN** la usuaria ha pasado de Diario a Informe
- **WHEN** usa atrás en el navegador
- **THEN** la pestaña actual es Diario

#### Scenario: Root and unknown addresses

- **WHEN** con sesión se abre `/` o una dirección que no existe
- **THEN** la pestaña actual es Diario

### Requirement: Logout available in every tab

La acción "Cerrar sesión" SHALL estar visible en las cuatro pestañas y SHALL poder usarse con el teclado.

#### Scenario: Present in the four tabs

- **WHEN** la usuaria recorre Diario, Tareas, Objetivos e Informe
- **THEN** "Cerrar sesión" está visible en cada una

#### Scenario: Not shown without a session

- **WHEN** se muestra la pantalla de acceso
- **THEN** no hay ni pestañas ni "Cerrar sesión"

### Requirement: Shell texts in Spanish

Todos los textos del marco y de la pantalla de acceso SHALL estar en español, y los mensajes que la API devuelve para desarrollo SHALL NOT mostrarse a la usuaria.

#### Scenario: API message is not shown

- **WHEN** la API responde a una operación con un error cuyo `message` está en inglés
- **THEN** la interfaz muestra su propio texto en español y no ese `message`
