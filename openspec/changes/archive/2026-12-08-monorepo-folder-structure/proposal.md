# Proposal

## Why

The repository has tooling (pnpm, ESLint, Prettier, Husky) and a decided architecture (`docs/arquitectura.md` §4, ADR-0001) but no monorepo layout. Later work (E1-1.1 API skeleton, E1-1.6 web skeleton) needs the workspaces and folders to exist so each can scaffold its own app without also deciding the layout.

## What Changes

- Add `pnpm-workspace.yaml` declaring `apps/*` and `packages/*`.
- Add `tsconfig.base.json` at the root (shared strict compiler options only).
- Create workspace packages `@diario/api`, `@diario/web` and `@diario/shared` with a minimal `package.json` each (no dependencies, no scripts).
- Create the folder tree from `docs/arquitectura.md` §4: the four Clean Architecture layers under `apps/api/src`, `prisma/` and `test/` in `apps/api`, the `app/features/shared/api` layout in `apps/web/src`, `kernel/` and `contracts/` in `packages/shared/src`, plus `e2e/`, `deploy/compose/`, `deploy/k8s/` and `.github/workflows/`. Empty folders are kept with `.gitkeep`.
- Update the "Project state" paragraph of `CLAUDE.md`.
- Out of scope: installing NestJS, Vite, Prisma, Jest or Vitest; application code; the ESLint import-boundaries rule; Docker, compose, CI and k8s contents; changing the placeholder `pnpm test`.

## Capabilities

### New Capabilities

- `monorepo-structure`: the pnpm workspace layout and folder tree that every application and package in the repository lives in.

### Modified Capabilities

## Impact

- New top-level folders: `apps/`, `packages/`, `e2e/`, `deploy/`, `.github/`.
- New root files: `pnpm-workspace.yaml`, `tsconfig.base.json`; `pnpm-lock.yaml` may change when workspaces are registered.
- `CLAUDE.md` documentation edit. No runtime behavior, APIs or dependencies change.
