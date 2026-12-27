# Spec Delta

## MODIFIED Requirements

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
