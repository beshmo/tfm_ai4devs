# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

The repository is at an early stage. The monorepo skeleton and pnpm workspaces (`@diario/api` in `apps/api`, `@diario/web` in `apps/web`, `@diario/shared` in `packages/shared`, plus `e2e/`, `deploy/` and `.github/workflows/`) follow `docs/arquitectura.md` §4. `apps/api` is a NestJS skeleton (E1-1.1): `GET /api/health`, the shared error schema, the 100 kB / JSON-only request limits and the layer folders. E1-1.2 adds Prisma 6 (`apps/api/prisma`), the `postgres` compose service and the `app_user`/`session` tables. E1-1.4 adds `POST /api/auth/login`, `POST /api/auth/logout` and `GET /api/auth/me` with sessions stored in PostgreSQL (`express-session` + `connect-pg-simple` on the `session` table) and a lockout after 3 consecutive failed logins per normalised username (15 min, `429` + `Retry-After`). E1-1.5 adds a global `SessionGuard` (`@Public()` only on login and health), the `@CurrentUserId()` decorator, 30-minute idle-expiry tests with a faked clock over both session stores, and the `demo`/`demo2` isolation harness for integration tests. E1-1.6 scaffolds `apps/web` (React + Vite, TanStack Query, Vitest + React Testing Library) and makes `packages/shared` a consumable TypeScript package. It now holds the login contracts (`@diario/shared/contracts`). E1-1.7 (done) adds the web login page, the session check on startup (`AuthGate`), logout and the shell with the four tabs as `react-router` routes (`/diary`, `/tasks`, `/objectives`, `/report`), still without content. Tooling (package manager, linting, formatting, git hooks) is set up — see below. The tech stack has been chosen (see **Tech stack** below and `docs/adr/0001-stack-tecnologico.md`).

Rules for the stories that fill the tabs (`apps/web`):

- Get the HTTP client from the context (`useApiClient()`, `apps/web/src/app/api-context.ts`), not from `api-client.ts`.
- Pass the query's `signal` to `request`, so that leaving the session cancels what is in flight.
- Do not use `refetchInterval`: polling would renew the 30-minute idle expiry.
- Do not keep the session in TanStack Query (no `useQuery(["me"])`): the client empties the cache on any `401`, and `AuthGate` owns that state.
- After a mutation, use `invalidateQueries`, not `setQueryData` with the response: an answer that arrives after logout would leave one user's data in the next user's cache.
- Component tests fake the API with MSW (`apps/web/src/test/server.ts`); an unhandled request fails the test.

## Tech stack

Decided in `docs/adr/0001-stack-tecnologico.md` (read it for rationale and alternatives considered):

- **Monorepo**: `pnpm` workspaces (`apps/api`, `apps/web`, a shared types/DTOs package) — no Nx/Turborepo.
- **Backend**: NestJS (TypeScript/Node.js), Prisma over PostgreSQL. Sequential per-user task IDs (RF-15) use an explicit transaction, not Prisma's `autoincrement()`. Sessions via `connect-pg-simple` on the same PostgreSQL database (no Redis).
- **Frontend**: React + Vite.
- **Tests**: Jest + supertest for backend contract/integration tests (idiomatic in Nest); Vitest + React Testing Library for frontend; Playwright for E2E.
- **Containers**: Docker images for `api` and `web`, built with [multi-stage builds](https://docs.docker.com/build/building/multi-stage/) (build stage with the full toolchain, slim final stage with only runtime artifacts); `docker compose` for local development and for the external reviewer.
- **CI**: GitHub Actions runs `make ci` on pull requests and on `main`, and builds and publishes the Docker images.
- **Cloud deployment**: Kubernetes on DOKS (managed control plane). PostgreSQL runs inside the cluster as a `StatefulSet` with a `PersistentVolumeClaim` (seed data only — the seed script must stay idempotent). Deploy to DOKS is manual (`kubectl apply`), not automated from CI.

## Tooling

- **Package manager**: `pnpm` (lockfile: `pnpm-lock.yaml`). Install with `pnpm install`.
- **Makefile** (`make help` lists every target): thin wrapper over the commands below, so local runs match CI. `make validate` = `format-check` + `lint` + `typecheck`; `make build`; `make test` (unit + contract, no Docker); `make test-integration` (starts `postgres` via `db-up`); `make test-integration-ci` (same tests through `apps/api/scripts/with-throwaway-postgres.sh`: a throwaway PostgreSQL container with the compose file's version, a random password and a free port on `127.0.0.1`, removed afterwards; needs Docker, no `.env`, leaves the development database alone); `make image` / `make image-check` (build + check the API image); `make ci` runs `install`, `validate`, `build`, `test`, `test-integration-ci` and `image-check` (it does not publish images). `.github/workflows/ci.yml` runs `make ci` on every pull request and every push to `main` (read-only, no secrets), taking the Node and pnpm versions from the `ARG`s in `apps/api/Dockerfile`. Database helpers: `db-up`, `db-down`, `db-generate`, `db-migrate`, `db-migrate-dev`. When adding a script or a workspace (e.g. `apps/web`), add the matching Makefile target. Needs GNU Make.
- **Commands**:
  - `pnpm test` — first builds `packages/shared`, then runs `pnpm -r --if-present test`: the real test suites of every workspace that defines a `test` script (today `@diario/api` and `@diario/web`).
  - **Shared package**: the API (CommonJS) loads `@diario/shared` from `packages/shared/dist`; Vite, Vitest and the web typecheck read `src/`. Build it (`make build-shared` or `pnpm --filter @diario/shared build`) before running any `pnpm --filter @diario/api ...` typecheck, test, build or start by hand, and again after editing it. The `make` targets that need it, `pnpm test` (and so the `pre-commit` hook) and `apps/api/Dockerfile` already do it.
  - `pnpm --filter @diario/api test` — Jest for `apps/api`: `unit` project (`src/**/*.spec.ts`, `test/**/*.spec.ts`) and `contract` project (`test/**/*.e2e-spec.ts`, supertest). Run one with `pnpm --filter @diario/api test:unit` or `test:contract`.
  - `pnpm --filter @diario/api build` / `start` / `start:dev` — compile with `nest build`, run `node dist/main.js` (port from `PORT`, default 3000), or watch mode.
  - **Database** (E1-1.2): copy `.env.example` to `.env` and fill it in (`.env` is git-ignored; `DATABASE_URL` must match the `POSTGRES_*` values). Start PostgreSQL with `docker compose --env-file .env -f deploy/compose/docker-compose.yml up -d postgres`. Then `pnpm --filter @diario/api db:migrate:deploy` applies the migrations (`db:migrate:dev` creates new ones, `db:generate` regenerates the Prisma client; `test:integration` runs it first. There is no `postinstall`: `pnpm --prod deploy` in the Docker image has no `prisma` CLI). Prisma is pinned to 6 (CommonJS); Prisma 7 is ESM-first.
  - **Seed** (E1-1.3): `pnpm --filter @diario/api db:seed` (or `make db-seed`) runs `apps/api/prisma/seed.ts` with `tsx`. It idempotently creates the users `demo` and `demo2` with fixed ids; their passwords come only from `SEED_USER1_PASSWORD` and `SEED_USER2_PASSWORD` in the environment (never written to the repository; `.env.example` keeps them empty) and are stored as Argon2id hashes. Without them the seed fails naming the missing variable and writes nothing. `tsx` and `argon2` are production dependencies on purpose: the `api` image runs the seed (`migrate-seed`), and the image has no `src/`, so `prisma/seed.ts` must not import from `src/`.
  - `pnpm --filter @diario/api test:integration` — Jest `integration` project (`test/**/*.int-spec.ts`) against real PostgreSQL: it creates a throwaway `diario_test_*` database, runs `prisma migrate deploy` on it and drops it at the end. Needs `postgres` up and `DATABASE_URL` (env or root `.env`). **`pnpm test` does not run it** (it runs only `unit` and `contract`, so the `pre-commit` hook needs no Docker).
  - **Web** (E1-1.6): `pnpm --filter @diario/web dev` (or `make start-web`) serves the SPA on `localhost:5173` and proxies `/api` to `http://localhost:3000` (override with `API_PROXY_TARGET`), so the browser always uses a single origin. `pnpm --filter @diario/web build` type-checks and builds to `apps/web/dist`; `pnpm --filter @diario/web test` runs Vitest (jsdom); `typecheck` runs `tsc --noEmit`. `make typecheck`/`build`/`test` include `@diario/web` and `@diario/shared`; `pnpm test` runs the web tests too (no Docker).
  - **Compose** (E1-1.6): `make compose-up` (needs `.env`) builds and starts `postgres`, `api` and `web`; the app is served on `http://localhost:8080` (`WEB_PORT` overrides it) with `/` for the SPA and `/api` proxied by nginx to the `api` service, which publishes no port (same origin, no CORS). `make compose-down` stops them. `apps/web/scripts/check-nginx.sh` tests `nginx.conf` against a fake upstream; `apps/web/scripts/check-image.sh diario-web` checks the built web image (`docker build -f apps/web/Dockerfile -t diario-web .`). Both need Docker. Startup order: `postgres` (healthy) → `migrate-seed` (runs `prisma migrate deploy` and the idempotent seed from the `api` image, then exits 0) → `api` (healthy on `/api/health`) → `web`; if `migrate-seed` fails, `api` and `web` do not start. It needs `SEED_USER1_PASSWORD` and `SEED_USER2_PASSWORD` in `.env` (never commit them). To verify without touching your dev database, use a throwaway project: `docker compose -p verify --env-file .env -f deploy/compose/docker-compose.yml up --build -d`, then `down -v`.
  - **Sessions** (E1-1.4): the API refuses to start without `SESSION_SECRET` in the environment (required, at least 32 characters, no default). Generate one with `openssl rand -base64 48` and put it only in the git-ignored `.env`; never commit it. `SESSION_COOKIE_SECURE` is empty by default, which makes the `sid` cookie `Secure`; only `false` turns it off, and `docker compose` sets `false` (it serves plain HTTP on localhost) while requiring `SESSION_SECRET` in `.env`. The zod schemas of the login contract live in `packages/shared/src/contracts` and are imported from `@diario/shared/contracts` (no root index). Failed-attempt counts live in API memory and reset on restart.
  - **Session guard** (E1-1.5): `SessionGuard` is registered globally (`APP_GUARD` in `AppModule`), so every route you add under `/api` answers `401 UNAUTHENTICATED` without a session and you do nothing to get that. `@Public()` (`apps/api/src/interface/session/public.decorator.ts`) opens a route and is used only by `POST /api/auth/login` and `GET /api/health`; `apps/api/test/session-guard.e2e-spec.ts` reads the registered routes from the Express router, calls each one without a cookie and fails if any other route answers, so a new route is covered without editing a list. Controllers get the caller only through `@CurrentUserId()` (from the session, never from the path, query, body or headers) and pass it explicitly to the use case. Idle expiry (30 min, renewed by each request) is tested with only `Date` faked (`jest.useFakeTimers({ doNotFake: [...] })`) in `test/session-expiry.e2e-spec.ts`.
  - **Isolation harness** (E1-1.5): `createIsolationContext()` in `apps/api/test/integration/support/isolation.ts` resets the throwaway database, seeds `demo` and `demo2`, logs both in and returns `{ app, as: { demo, demo2 }, ids, close }`; each `as.<user>` exposes `get/post/put/patch/delete` with that user's cookie already set. It also provides `expectNotFound(res)` (`404 NOT_FOUND` without resource data, D-8) and `expectUnchanged(read, act, { expectedReadStatus?, expectForeignNotFound? })` (the owner's reading must answer 200 by default and not change after the other user's action, which must not answer 2xx; `expectForeignNotFound: true` also applies `expectNotFound` to it). Every story that adds records adds `apps/api/test/integration/isolation/<resource>.int-spec.ts` covering reads (the other user's data absent from lists, counters, report and export), updates and deletes (`expectNotFound` + `expectUnchanged`). These tests run in the `integration` project: **`make test` does not run them; validate with `make test-integration`** (`make ci` runs them too). Passwords come from `SEED_USER1_PASSWORD`/`SEED_USER2_PASSWORD` in the Jest process environment when both are set; otherwise random ones are generated for the throwaway database; never literals. `session-expiry.int-spec.ts` proves the 30-minute idle expiry over `connect-pg-simple` with a faked `Date`.
  - `pnpm eslint .` — lint with ESLint (`eslint.config.mts`). It enforces that `apps/api/src/domain` and `apps/api/src/application` never import `@nestjs/*` or `@prisma/client`. `domain` and `application` also never import `zod` or `@diario/shared/contracts`, and `infrastructure` never imports `@diario/shared/contracts`.
  - `pnpm prettier --write .` — format with Prettier (`.prettierrc.json`, `.prettierignore`).
- **Docker images** (build context is always the repository root): `docker build -f apps/api/Dockerfile -t diario-api .`, then `apps/api/scripts/check-image.sh diario-api` checks non-root user, no sources or dev tooling and no secrets. `.github/workflows/images.yml` builds on every push/PR and publishes to GHCR from `main` only (tag = commit SHA); it never deploys. The `web` image is built from `apps/web/Dockerfile` (check it with `apps/web/scripts/check-image.sh`).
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
