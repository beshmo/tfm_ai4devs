# Spec Delta

## ADDED Requirements

### Requirement: Waiting time is exposed

Cuando una respuesta de error lleva una cabecera `Retry-After` con un número entero de segundos no negativo, el error que recibe el llamador SHALL incluir ese tiempo. Si la cabecera falta o no es válida, el error SHALL indicarlo como ausente.

#### Scenario: Rate limited login

- **WHEN** el inicio de sesión recibe `429` con `Retry-After: 900`
- **THEN** el llamador recibe un error con estado `429`, `code` `RATE_LIMITED` y un tiempo de espera de 900 segundos, sin aviso de sesión perdida

#### Scenario: Missing or invalid header

- **WHEN** una respuesta de error no lleva `Retry-After` o lleva un valor que no es un entero no negativo
- **THEN** el error no tiene tiempo de espera y conserva su estado, `code` y `message`
