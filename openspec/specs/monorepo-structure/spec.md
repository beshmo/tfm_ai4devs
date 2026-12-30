# monorepo-structure Specification

## Purpose

Defines the pnpm workspace layout and folder tree of the monorepo, so applications, shared packages, end-to-end tests and deployment assets each have a fixed, discoverable place.

## Requirements

### Requirement: Workspaces are declared

The repository SHALL declare `apps/*` and `packages/*` as pnpm workspaces, with one private package per workspace: `@diario/api`, `@diario/web` and `@diario/shared`.

#### Scenario: Workspaces resolve

- **WHEN** `pnpm install` runs at the repository root
- **THEN** it succeeds and `pnpm ls -r --depth -1` lists `@diario/api`, `@diario/web` and `@diario/shared`

#### Scenario: Packages are not publishable

- **WHEN** any workspace `package.json` is read
- **THEN** it has `"private": true`

### Requirement: API layer folders

`apps/api` SHALL contain `src/domain`, `src/application`, `src/infrastructure` and `src/interface`, plus `prisma/` and `test/`.

#### Scenario: Layer folders exist

- **WHEN** the tree of `apps/api` is listed from a fresh clone
- **THEN** all six folders are present

### Requirement: Web folders

`apps/web/src` SHALL contain `app`, `shared` and `api`, and `features` with `diary`, `tasks`, `objectives` and `report`.

#### Scenario: Feature folders exist

- **WHEN** the tree of `apps/web/src` is listed from a fresh clone
- **THEN** the folders `app`, `shared`, `api` and `features/{diary,tasks,objectives,report}` are present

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

### Requirement: Cross-cutting folders

The repository SHALL contain `e2e/`, `deploy/compose/`, `deploy/k8s/` and `.github/workflows/` at the locations defined in `docs/arquitectura.md` §4.

#### Scenario: Empty folders are versioned

- **WHEN** a fresh clone is made
- **THEN** every folder of the tree exists, including those without other content
