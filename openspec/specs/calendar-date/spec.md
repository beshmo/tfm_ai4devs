# calendar-date Specification

## Purpose

Define la fecha de calendario sin hora ni zona (RNF-4) que comparten la API y la web, para que una misma fecha signifique lo mismo en todo el sistema.

## Requirements

### Requirement: Calendar date format

Una fecha de calendario SHALL crearse solo a partir de un texto `AAAA-MM-DD` que exista en el calendario gregoriano, con año entre 0001 y 9999. Cualquier otro texto SHALL rechazarse. La fecha SHALL ser inmutable y volver a escribirse exactamente igual.

#### Scenario: Valid dates

- **WHEN** se crea una fecha a partir de `2026-11-23` o `2028-02-29`
- **THEN** se acepta y su texto es el mismo

#### Scenario: Dates that do not exist

- **WHEN** se intenta con `2026-02-29`, `1900-02-29`, `2026-04-31`, `2026-13-01`, `2026-00-10` o `0000-01-01`
- **THEN** se rechaza

#### Scenario: Other formats

- **WHEN** se intenta con un texto vacío, `2026-1-5`, `20260105`, ` 2026-01-05`, `2026-01-05T00:00:00Z` o `2026-01-05` seguido de un salto de línea
- **THEN** se rechaza

### Requirement: Calendar date comparison

Dos fechas de calendario SHALL poder compararse por orden e igualdad y SHALL poder obtenerse el número de días entre ellas, con signo.

#### Scenario: Order and equality

- **WHEN** se comparan `2026-09-30` y `2026-10-01`
- **THEN** la primera es anterior a la segunda, y cada una es igual solo a otra con el mismo texto

#### Scenario: Days across boundaries

- **WHEN** se piden los días de `2026-12-31` a `2027-01-01`, de `2028-02-28` a `2028-03-01` y de `2027-01-01` a `2026-12-31`
- **THEN** son 1, 2 y -1

### Requirement: Calendar date is independent of the time zone

Crear, comparar y escribir fechas de calendario SHALL dar el mismo resultado en cualquier zona horaria y SHALL NOT consultar el reloj.

#### Scenario: Day of a clock change

- **WHEN** se cuentan los días de `2026-03-28` a `2026-03-30` en un proceso con zona `Europe/Madrid`
- **THEN** son 2, igual que con zona `UTC`
