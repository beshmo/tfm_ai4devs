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

`@diario/shared` SHALL poder importarse desde `@diario/web` y desde `@diario/api` como paquete del workspace, sin duplicar tipos ni esquemas, y SHALL funcionar en la compilación, en las pruebas y en las imágenes Docker de los dos.

#### Scenario: Import from web

- **WHEN** `apps/web` importa un símbolo exportado por `@diario/shared`
- **THEN** el typecheck, el build y las pruebas lo resuelven

#### Scenario: Import from the API

- **WHEN** `apps/api` importa un contrato de `@diario/shared`
- **THEN** el typecheck, el build y las pruebas lo resuelven

#### Scenario: API image

- **WHEN** se construye la imagen de `api` desde un clon limpio y se arranca
- **THEN** la API carga los contratos compartidos ya compilados, sin fuentes TypeScript de `shared` en la imagen

#### Scenario: One login contract

- **WHEN** se busca en el repositorio la definición de los esquemas de la petición de login y de la usuaria
- **THEN** hay una sola, en `packages/shared`, y la usan `web` y `api`
