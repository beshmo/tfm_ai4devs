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

`packages/shared/src` SHALL contain separate `kernel` and `contracts` folders, and the package SHALL NOT provide a root index that re-exports both.

#### Scenario: Separate entry folders

- **WHEN** the tree of `packages/shared` is listed
- **THEN** `src/kernel` and `src/contracts` exist and there is no `src/index.ts`

### Requirement: Cross-cutting folders

The repository SHALL contain `e2e/`, `deploy/compose/`, `deploy/k8s/` and `.github/workflows/` at the locations defined in `docs/arquitectura.md` §4.

#### Scenario: Empty folders are versioned

- **WHEN** a fresh clone is made
- **THEN** every folder of the tree exists, including those without other content

### Requirement: No application code or dependencies

The scaffolding SHALL NOT add application source files, runtime or development dependencies, or per-package scripts, and SHALL NOT change the root `test` script.

#### Scenario: No new check failures

- **WHEN** `pnpm eslint .`, `pnpm prettier --check .` and `pnpm test` run after the change
- **THEN** they report no failures beyond those already present before the change
