# Design

## Context

Layout is already fixed by `docs/arquitectura.md` §4 and ADR-0001 (pnpm workspaces, no Nx/Turborepo). The repo has root tooling only; `pnpm test` is a placeholder and Husky runs `pnpm test` and lint-staged on commit. Backlog tickets E1-1.1 and E1-1.6 own the real scaffolds. See proposal.md for scope.

## Goals / Non-Goals

**Goals:**

- Make the §4 tree exist and be versioned, with workspaces resolvable by pnpm.
- Leave all existing checks and hooks passing.

**Non-Goals:**

- Any framework scaffold, dependency, per-app `tsconfig.json`, ESLint boundaries rule, Docker/CI/k8s content.

## Decisions

- **Package scope `@diario/*`**: short, descriptive of the product, and avoids the root name `tfm_ai4devs`. Alternative: `@tfm/*`; rejected as tied to the course, not the product.
- **`.gitkeep` in empty leaf folders**: git does not track empty directories and the tree must survive a clone. Alternative: README placeholders; rejected as noisier. `.gitkeep` is removed by whichever later ticket first adds a real file there.
- **Minimal `package.json` per package** (`name`, `version`, `private`): enough for pnpm to register the workspace. Scripts and dependencies arrive with each scaffold, so no half-configured tooling is created. `packages/shared` declares no `exports` yet; the separate `./kernel` and `./contracts` entry points are added with the first code, to avoid pointing `exports` at nonexistent files.
- **Only `tsconfig.base.json` at the root** (strict, ES2022, no `paths`, no `include`): per-app configs depend on NestJS and Vite defaults, so they come with E1-1.1/E1-1.6.
- **Root `package.json` untouched**: `pnpm test` stays the placeholder, as `CLAUDE.md` instructs, until E1-1.1 makes it real.

## Risks / Trade-offs

- [Workspaces with no dependencies change `pnpm-lock.yaml`] → Run `pnpm install` and commit the lockfile diff if any.
- [Prettier/ESLint pick up new JSON files] → Verify with `pnpm prettier --check .` and `pnpm eslint .` before committing.
- [`.gitkeep` files linger after real files appear] → Accepted; harmless, removed opportunistically.
