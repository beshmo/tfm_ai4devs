# Proposal

## Why

`make ci`, y por tanto el check de cada PR y de `main`, no ejecuta los tests de integración: un fallo en las migraciones, el _seed_, las sesiones en PostgreSQL o el aislamiento entre usuarios pasa con el check en verde.

Petición de la propietaria: "incorpora también las pruebas de integración en el comando "make ci" y GH Actions, cuando tengamos pruebas E2E las incorporaremos también". Es una tarea de plataforma, sin historia asociada (`docs/backlog/backlog-mvp.md`, "Fuera de los tickets de historias: plataforma"), y amplía el change archivado `add-ci-validation-workflow`.

## What Changes

- `make ci` ejecuta también los tests de integración, contra un PostgreSQL desechable que se crea y se borra en cada ejecución, igual en local y en el runner.
- Nuevo script `apps/api/scripts/with-throwaway-postgres.sh` y nuevo objetivo `make test-integration-ci`, que `ci` incluye.
- GitHub Actions los ejecuta sin cambiar los pasos de `ci.yml`, porque ya lanza `make ci`.
- `make test-integration` sigue igual: usa el PostgreSQL de desarrollo y el `.env`.
- Se actualizan `README.md`, `CLAUDE.md` y los comentarios afectados del `Makefile`.

**Fuera de este change**: E2E (todavía no existen; se incorporarán a `make ci` cuando lleguen con E2-1.8), `pnpm audit`, `images.yml` y cualquier cambio en los tests o en el código de la aplicación.

No hay cambios **BREAKING**. `make ci` ya necesitaba Docker para `image-check`.

## Capabilities

### New Capabilities

<!-- Ninguna. -->

### Modified Capabilities

- `ci-validation`: la validación incluye los tests de integración, con una base de datos desechable y aislada de la de desarrollo.

## Impact

- Archivo nuevo: `apps/api/scripts/with-throwaway-postgres.sh`. Modificados: `Makefile`, `README.md` y `CLAUDE.md`.
- Sin cambios en `.github/workflows/`, `package.json`, el lockfile ni el código de `apps/*` y `packages/*`.
- `make ci` tarda unos 40 s más (medido en local).
- Seguridad (OWASP): A01 (el aislamiento entre usuarios pasa a comprobarse en cada PR), A02 y A07 (contraseña aleatoria por ejecución, ni en el repositorio ni en el log), A05 (puerto solo en `127.0.0.1`, sin secretos en CI), A06 (misma imagen de PostgreSQL que en desarrollo). El resto no aplica: no hay superficie de aplicación nueva.
