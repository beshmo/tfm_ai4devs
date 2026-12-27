# Proposal

## Why

Hoy GitHub Actions solo construye y publica imágenes (`images.yml`): ningún PR ni merge a `main` comprueba formato, lint, tipos, compilación ni tests. Esas comprobaciones ya están reunidas en `make ci`, pero solo se ejecutan si alguien las lanza en local.

Petición de la propietaria: que se realice un `make ci` para cada PR y merge a `main`. Es una tarea de plataforma, sin historia asociada (`docs/backlog/backlog-mvp.md`, "Fuera de los tickets de historias: plataforma").

## What Changes

- Nuevo `.github/workflows/ci.yml`: ejecuta `make ci` en cada pull request y en cada push a `main` (un merge a `main` es un push a `main`), sin repetir sus pasos en YAML.
- Permisos de solo lectura, sin secretos, acciones fijadas por SHA, tiempo máximo y cancelación de ejecuciones obsoletas solo en PR.
- Node y pnpm se leen de `apps/api/Dockerfile`, sin otra copia de las versiones.
- Se actualizan `README.md`, `CLAUDE.md` y la cabecera del `Makefile` donde quedan desfasados.

**Fuera de este change**: tests de integración y E2E en CI, `pnpm audit`, cambios en `images.yml`, publicación, despliegue y protección de `main` (ajuste manual en GitHub).

No hay cambios **BREAKING**.

## Capabilities

### New Capabilities

- `ci-validation`: validación automática de cada pull request y de cada push a `main` con el mismo comando que se usa en local.

### Modified Capabilities

<!-- Ninguna: image-ci-pipeline no cambia. -->

## Impact

- Archivo nuevo: `.github/workflows/ci.yml`. Modificados: `README.md`, `CLAUDE.md`, `Makefile` (solo el comentario de cabecera).
- Sin cambios en el código de `apps/*` ni `packages/*`, ni en `package.json` o el lockfile.
- Acciones de terceros nuevas en CI: `pnpm/action-setup` y `actions/setup-node`.
- Seguridad (OWASP): A01 (permisos mínimos), A05 (sin secretos ni `pull_request_target`), A06 (lockfile congelado), A08 (acciones por SHA). El resto de categorías no aplica: no hay superficie de aplicación nueva.
