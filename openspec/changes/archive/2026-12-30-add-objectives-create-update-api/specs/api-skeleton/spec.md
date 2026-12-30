# Spec Delta

## ADDED Requirements

### Requirement: Error logs carry no record contents

Ante un fallo inesperado de la base de datos, el registro del servidor SHALL identificar el tipo de error, su código si lo tiene y, cuando pueda distinguirse del mensaje, dónde ocurrió (si no, no se registra ninguna posición), y SHALL NOT incluir el mensaje original, que puede contener la fila rechazada o los valores enviados.

#### Scenario: Database failure while saving

- **WHEN** la base de datos rechaza una escritura con un error cuyo mensaje contiene el texto enviado por la usuaria
- **THEN** la respuesta es `500` `INTERNAL_ERROR`, y ni la respuesta ni el registro contienen ese texto

#### Scenario: Other unexpected failure

- **WHEN** un controlador lanza un error no previsto que no procede de la base de datos
- **THEN** el registro conserva el mensaje y la traza, y la respuesta no los incluye
