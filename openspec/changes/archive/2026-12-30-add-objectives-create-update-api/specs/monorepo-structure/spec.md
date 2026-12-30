# Spec Delta

## MODIFIED Requirements

### Requirement: Shared package entry folders

`packages/shared/src` SHALL contain separate `kernel` and `contracts` folders, each published as its own entry point (`@diario/shared/kernel` and `@diario/shared/contracts`), and the package SHALL NOT provide a root index that re-exports both. `kernel` SHALL NOT import external packages or `contracts`; every layer of `apps/api` and `apps/web` MAY import `kernel`.

#### Scenario: Separate entry folders

- **WHEN** the tree of `packages/shared` is listed
- **THEN** `src/kernel` and `src/contracts` exist and there is no `src/index.ts`

#### Scenario: Kernel resolves from api and web

- **WHEN** `apps/api` and `apps/web` import a symbol from `@diario/shared/kernel`
- **THEN** it type-checks and runs in both, and also inside the `api` image

#### Scenario: Kernel is allowed in the inner layers

- **WHEN** a file of `apps/api/src/domain` or `apps/api/src/application` imports `@diario/shared/kernel`
- **THEN** the lint check accepts it, and still rejects `zod` and `@diario/shared/contracts`

#### Scenario: Kernel stays pure

- **WHEN** a file of `packages/shared/src/kernel` imports `zod`, any other package or `../contracts`
- **THEN** the lint check fails
