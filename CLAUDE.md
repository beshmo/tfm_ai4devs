# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

The repository is at an early stage. The monorepo skeleton and pnpm workspaces (`@diario/api` in `apps/api`, `@diario/web` in `apps/web`, `@diario/shared` in `packages/shared`, plus `e2e/`, `deploy/` and `.github/workflows/`) follow `docs/arquitectura.md` §4. `apps/api` is a NestJS skeleton (E1-1.1): `GET /api/health`, the shared error schema, the 100 kB / JSON-only request limits and the layer folders. E1-1.2 adds Prisma 6 (`apps/api/prisma`), the `postgres` compose service and the `app_user`/`session` tables. `apps/web` and `packages/shared` still have no dependencies, scripts or source (empty folders hold a `.gitkeep`). Tooling (package manager, linting, formatting, git hooks) is set up — see below. The tech stack has been chosen (see **Tech stack** below and `docs/adr/0001-stack-tecnologico.md`). Once `apps/web` is scaffolded (E1-6), add its commands here.

## Tech stack

Decided in `docs/adr/0001-stack-tecnologico.md` (read it for rationale and alternatives considered):

- **Monorepo**: `pnpm` workspaces (`apps/api`, `apps/web`, a shared types/DTOs package) — no Nx/Turborepo.
- **Backend**: NestJS (TypeScript/Node.js), Prisma over PostgreSQL. Sequential per-user task IDs (RF-15) use an explicit transaction, not Prisma's `autoincrement()`. Sessions via `connect-pg-simple` on the same PostgreSQL database (no Redis).
- **Frontend**: React + Vite.
- **Tests**: Jest + supertest for backend contract/integration tests (idiomatic in Nest); Vitest + React Testing Library for frontend; Playwright for E2E.
- **Containers**: Docker images for `api` and `web`, built with [multi-stage builds](https://docs.docker.com/build/building/multi-stage/) (build stage with the full toolchain, slim final stage with only runtime artifacts); `docker compose` for local development and for the external reviewer.
- **CI**: GitHub Actions builds and publishes the Docker images.
- **Cloud deployment**: Kubernetes on DOKS (managed control plane). PostgreSQL runs inside the cluster as a `StatefulSet` with a `PersistentVolumeClaim` (seed data only — the seed script must stay idempotent). Deploy to DOKS is manual (`kubectl apply`), not automated from CI.

## Tooling

- **Package manager**: `pnpm` (lockfile: `pnpm-lock.yaml`). Install with `pnpm install`.
- **Makefile** (`make help` lists every target): thin wrapper over the commands below, so local runs match CI. `make validate` = `format-check` + `lint` + `typecheck`; `make build`; `make test` (unit + contract, no Docker); `make test-integration` (starts `postgres` via `db-up`); `make image` / `make image-check` (build + check the API image); `make ci` runs `install`, `validate`, `build`, `test` and `image-check` (it does not run integration tests nor publish images). Database helpers: `db-up`, `db-down`, `db-generate`, `db-migrate`, `db-migrate-dev`. When adding a script or a workspace (e.g. `apps/web`), add the matching Makefile target. Needs GNU Make.
- **Commands**:
  - `pnpm test` — runs `pnpm -r --if-present test`: the real test suites of every workspace that defines a `test` script (today `@diario/api`).
  - `pnpm --filter @diario/api test` — Jest for `apps/api`: `unit` project (`src/**/*.spec.ts`, `test/**/*.spec.ts`) and `contract` project (`test/**/*.e2e-spec.ts`, supertest). Run one with `pnpm --filter @diario/api test:unit` or `test:contract`.
  - `pnpm --filter @diario/api build` / `start` / `start:dev` — compile with `nest build`, run `node dist/main.js` (port from `PORT`, default 3000), or watch mode.
  - **Database** (E1-1.2): copy `.env.example` to `.env` and fill it in (`.env` is git-ignored; `DATABASE_URL` must match the `POSTGRES_*` values). Start PostgreSQL with `docker compose --env-file .env -f deploy/compose/docker-compose.yml up -d postgres`. Then `pnpm --filter @diario/api db:migrate:deploy` applies the migrations (`db:migrate:dev` creates new ones, `db:generate` regenerates the Prisma client; `test:integration` runs it first. There is no `postinstall`: `pnpm --prod deploy` in the Docker image has no `prisma` CLI). Prisma is pinned to 6 (CommonJS); Prisma 7 is ESM-first.
  - **Seed** (E1-1.3): `pnpm --filter @diario/api db:seed` (or `make db-seed`) runs `apps/api/prisma/seed.ts` with `tsx`. It idempotently creates the users `demo` and `demo2` with fixed ids; their passwords come only from `SEED_USER1_PASSWORD` and `SEED_USER2_PASSWORD` in the environment (never written to the repository; `.env.example` keeps them empty) and are stored as Argon2id hashes. Without them the seed fails naming the missing variable and writes nothing. `tsx` and `argon2` are production dependencies on purpose: the `api` image runs the seed (`migrate-seed`), and the image has no `src/`, so `prisma/seed.ts` must not import from `src/`.
  - `pnpm --filter @diario/api test:integration` — Jest `integration` project (`test/**/*.int-spec.ts`) against real PostgreSQL: it creates a throwaway `diario_test_*` database, runs `prisma migrate deploy` on it and drops it at the end. Needs `postgres` up and `DATABASE_URL` (env or root `.env`). **`pnpm test` does not run it** (it runs only `unit` and `contract`, so the `pre-commit` hook needs no Docker).
  - `pnpm eslint .` — lint with ESLint (`eslint.config.mts`). It enforces that `apps/api/src/domain` and `apps/api/src/application` never import `@nestjs/*` or `@prisma/client`.
  - `pnpm prettier --write .` — format with Prettier (`.prettierrc.json`, `.prettierignore`).
- **Docker images** (build context is always the repository root): `docker build -f apps/api/Dockerfile -t diario-api .`, then `apps/api/scripts/check-image.sh diario-api` checks non-root user, no sources or dev tooling and no secrets. `.github/workflows/images.yml` builds on every push/PR and publishes to GHCR from `main` only (tag = commit SHA); it never deploys. The `web` image and compose integration wait for E1-1.2, E1-1.3 and E1-1.6.
- **NestJS version**: `apps/api` uses NestJS 11 (CommonJS). NestJS 12 is ESM-only and Jest can only load it on Node 24.9+; stay on 11 until Node 24 or another test runner is adopted.
- **Git hooks** (Husky, `.husky/`, installed via the `prepare` script on `pnpm install`):
  - `pre-commit` — runs `pnpm test` then `pnpm lint-staged` (runs `eslint --fix` on staged `*.ts` files and `prettier --write` on staged `*.md` files, per `.lintstagedrc.json`).
  - `commit-msg` — rejects any commit whose message contains a `Co-Authored-By` trailer.
- **Claude Code hook** (`.claude/settings.json`, `PreToolUse`/`Bash`, script in `.claude/hooks/block-main-commit.js`): blocks any `git commit` run while on the `main` branch. Create and switch to a branch first — see **Branches** below.

## Development workflow: OpenSpec (spec-driven)

Work is organized with [OpenSpec](https://github.com/Fission-AI/OpenSpec) using the `spec-driven` schema (`openspec/config.yaml`):

- `openspec/specs/` — current, accepted specifications (source of truth for system behavior).
- `openspec/changes/<change>/` — in-progress change proposals (proposal, design, delta specs, tasks).
- `openspec/changes/archive/` — completed changes.

Lifecycle, via the slash commands in `.claude/commands/opsx/` (backed by skills in `.claude/skills/openspec-*`):

1. `/opsx:explore` — think through an idea before committing to a change.
2. `/opsx:propose` — create a change with all artifacts.
3. `/opsx:apply` — implement the change's tasks.
4. `/opsx:verify` — check the implementation matches the change artifacts.
5. `/opsx:sync` — merge delta specs into `openspec/specs/` (without archiving).
6. `/opsx:archive` — finalize and archive the change.

New features should go through a change proposal rather than being implemented ad hoc.

## Project standards (from `docs/base-standards.md`)

- **TDD**: write the tests first, confirm they fail, then write the code to make them pass.
- **Ask before assuming**: when something is unclear, ask the user instead of guessing.
- **Clean Architecture** (`apps/api`): domain and use-case logic never import `@nestjs/*` or `@prisma/client` — dependencies always point inward (infrastructure/interface depend on domain, never the reverse). See `docs/adr/0002-practicas-de-ingenieria.md` for the layering and how NestJS DI wires it.
- **OWASP Top 10 by default**: consider all ten categories when designing each feature, not as a separate audit at the end. See `docs/adr/0002-practicas-de-ingenieria.md` for the reading of each category applied to this product.
- **Language**:
  - Spanish: README, guides, ADRs, PRDs, backlog (and other human-facing docs).
  - English: source code, API specs and endpoints, data schemas and database names, config files and scripts, git commit messages, test names and descriptions.
- **Commits**: [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) (e.g. `feat: ...`, `fix: ...`, `docs: ...`).
- **Branches**: [Conventional Branch](https://conventionalbranch.org/v1.1.0/) (e.g. `feature/...`, `bugfix/...`, `chore/...`). Never commit directly to `main` — a Claude Code hook blocks it (see **Tooling** above). Before committing, create a branch off `main` with one of these prefixes, e.g. `git checkout -b feature/<name>`, and commit there; open a PR back into `main` when the work is ready.
