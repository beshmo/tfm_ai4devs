# Tasks

Todas las tareas se comprueban en local. Lo que solo se ve en GitHub está en "Workflow follow-up". `actionlint` 1.7.12 se descarga fuera del repositorio, verificando su checksum; no se añade como dependencia.

## 1. Workflow de validación

- [x] 1.1 Escribir primero, fuera del repositorio, un script de comprobación de `.github/workflows/ci.yml` y verlo fallar porque el fichero no existe. Comprueba: `actionlint` sin errores; disparadores `pull_request` y `push` solo a `main`; `contents: read` como único permiso; todo `uses:` con SHA de 40 caracteres y comentario de versión; `timeout-minutes`; el grupo de concurrencia de design.md (decisión 6); un paso `run: make ci`; ausencia de `secrets.`, `pull_request_target`, `docker/login-action`, `kubectl` y de otros comandos `pnpm` o `make`. Verificación: termina con código distinto de 0 (cubre "Validate pull requests and main", "Same command as local", "Least-privilege validation" y "Bounded and non-redundant runs").
- [x] 1.2 Crear `.github/workflows/ci.yml` según design.md (decisiones 1 a 8), con comentarios en inglés y el estilo de `images.yml`. Verificación: el script de 1.1 termina con código 0 y `pnpm prettier --check .github/workflows/ci.yml` pasa.
- [x] 1.3 Probar en local el paso que lee las versiones, ejecutando su script con `bash -e` y un `GITHUB_OUTPUT` temporal. Verificación: con `apps/api/Dockerfile` devuelve `node=22.22.1` y `pnpm=12.21.0`; con una copia del Dockerfile con otras versiones devuelve esas; con una copia sin alguno de los `ARG` termina con error y nombra el fichero (cubre "Toolchain versions match the images").

## 2. Documentación

- [x] 2.1 Actualizar `README.md`: en "Integración continua" (§2.4), describir `ci.yml` junto a `images.yml` (cuándo se ejecuta, que lanza `make ci`, que no usa secretos y que no incluye integración, E2E ni `pnpm audit`) y corregir la frase del "pipeline previsto"; en la fila **CI** de la tabla de componentes, el comentario de `.github/workflows/` del árbol y el nodo de GitHub Actions del diagrama, distinguir lo que ya se ejecuta de lo previsto. Verificación: ninguna frase afirma que CI ejecute hoy integración, E2E o `pnpm audit`, y `pnpm prettier --check README.md` pasa.
- [x] 2.2 Actualizar `CLAUDE.md` (sección Tooling: `ci.yml` ejecuta `make ci` en cada PR y push a `main`, y toma Node y pnpm de `apps/api/Dockerfile`) y la cabecera del `Makefile` (que hoy solo cita `images.yml`). Verificación: `grep -n 'ci.yml' CLAUDE.md Makefile` encuentra ambas menciones y `make help` sigue funcionando.

## 3. Comprobación de conjunto

- [x] 3.1 Con Docker activo, ejecutar `make ci` completo en una copia limpia del árbol de trabajo (con los cambios de este change), sin `.env` y con el entorno vacío salvo `HOME`, `PATH` y `CI=true`. Verificación: termina con código 0, incluido `check-image.sh` con `all checks passed` (cubre "Clean runner without configuration").
- [x] 3.2 Comprobar que un fallo se propaga: en esa copia, introducir un error de formato y repetir `make ci`. Verificación: termina con código distinto de 0 (cubre "Validation step fails").
- [x] 3.3 Ejecutar `openspec validate add-ci-validation-workflow --strict`. Verificación: sin errores.

## Workflow follow-up

Requieren push o ajustes en GitHub, con permiso de la propietaria; no bloquean el archivado.

- Abrir el PR y confirmar que el check `make ci` aparece y pasa; tras el merge, confirmar que se ejecuta en `main`.
- Hacer dos push seguidos al PR y confirmar que se cancela la primera ejecución.
- Decidir si se añade `make ci` como check obligatorio en el ruleset de `main` (ajuste manual).
- Archivar el change cuando se cumplan los requisitos de revisión del proyecto.
