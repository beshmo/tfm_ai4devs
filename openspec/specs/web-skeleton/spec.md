# web-skeleton Specification

## Purpose

Define la base ejecutable de la aplicación web: que se pueda arrancar, construir, probar y tipar de forma reproducible antes de añadir pantallas.

## Requirements

### Requirement: Buildable single-page app

`apps/web` SHALL compilar a una SPA estática con `pnpm --filter @diario/web build`, sin necesitar la API ni la base de datos, y sin incluir secretos ni URLs absolutas de la API en el resultado.

#### Scenario: Production build

- **WHEN** se ejecuta el build de `@diario/web` con el repositorio recién instalado
- **THEN** termina con éxito y deja un `index.html` con sus recursos estáticos

#### Scenario: No absolute API URL in the bundle

- **WHEN** se inspecciona el resultado del build
- **THEN** las llamadas a la API usan rutas relativas bajo `/api`

### Requirement: Frontend test infrastructure

`@diario/web` SHALL definir un script `test` que ejecute Vitest con entorno de DOM y React Testing Library, y el script raíz `pnpm test` SHALL incluirlo sin requerir Docker.

#### Scenario: Web tests run from the root

- **WHEN** se ejecuta `pnpm test` en la raíz
- **THEN** se ejecutan también las pruebas de `@diario/web`

#### Scenario: Component rendering is testable

- **WHEN** una prueba monta un componente con React Testing Library
- **THEN** puede consultar el DOM renderizado sin un navegador real

### Requirement: Web workspace gates

`@diario/web` SHALL pasar `make validate` (formato, lint y comprobación de tipos) y `make build` junto al resto del monorepo.

#### Scenario: Type error is caught

- **WHEN** `apps/web` contiene un error de tipos
- **THEN** `make validate` falla

### Requirement: Shared package consumable

`@diario/shared` SHALL poder importarse desde `@diario/web` como paquete del workspace, sin duplicar tipos. Su uso desde `@diario/api` (CommonJS) queda fuera hasta que una historia lo necesite y se compile `shared` a un formato que la API pueda resolver.

#### Scenario: Import from web

- **WHEN** `apps/web` importa un símbolo exportado por `@diario/shared`
- **THEN** el typecheck, el build y las pruebas lo resuelven
