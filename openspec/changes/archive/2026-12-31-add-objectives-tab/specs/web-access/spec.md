# Spec Delta

## MODIFIED Requirements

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
