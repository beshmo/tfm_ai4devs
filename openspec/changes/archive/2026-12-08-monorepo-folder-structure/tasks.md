# Tasks

## 1. Workspaces and base config

- [x] 1.1 Before creating anything, confirm the tree is absent: `ls apps packages e2e deploy` fails; then create `pnpm-workspace.yaml` (`apps/*`, `packages/*`) and `tsconfig.base.json` (strict, ES2022, no paths)
- [x] 1.2 Create `apps/api`, `apps/web` and `packages/shared` each with a minimal private `package.json` (`@diario/api`, `@diario/web`, `@diario/shared`); verify `pnpm install` succeeds and `pnpm ls -r --depth -1` lists the three packages

## 2. Folder tree

- [x] 2.1 Create `apps/api/src/{domain,application,infrastructure,interface}`, `apps/api/prisma`, `apps/api/test` with `.gitkeep`; verify with `find apps/api -type d`
- [x] 2.2 Create `apps/web/src/{app,shared,api}` and `apps/web/src/features/{diary,tasks,objectives,report}` with `.gitkeep`; verify with `find apps/web -type d`
- [x] 2.3 Create `packages/shared/src/{kernel,contracts}`, `e2e`, `deploy/{compose,k8s}` and `.github/workflows` with `.gitkeep`; verify no `packages/shared/src/index.ts` exists and `git ls-files | grep .gitkeep` lists every empty folder

## 3. Docs and checks

- [x] 3.1 Update the "Project state" paragraph in `CLAUDE.md` (folder skeleton and workspaces exist; apps still have no code; `pnpm test` remains a placeholder); verify the text matches the repo state
- [x] 3.2 Verify `pnpm eslint .`, `pnpm prettier --check .`, `pnpm test` and `openspec validate monorepo-folder-structure` all pass
