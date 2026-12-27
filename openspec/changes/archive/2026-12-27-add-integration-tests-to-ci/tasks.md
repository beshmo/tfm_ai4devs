# Tasks

Todo se comprueba en local; lo que solo se ve en GitHub está en "Workflow follow-up". Las pruebas se hacen en un clon temporal fuera del repositorio, con `IMAGE_NAME=diario-ci-probe` para no pisar la imagen local `diario-api`; al acabar se borran el clon y esa imagen. No se tocan los contenedores ni volúmenes existentes y no se lee ni se muestra `.env`.

## 1. PostgreSQL desechable

- [x] 1.1 Escribir primero, fuera del repositorio, un script de comprobación de `apps/api/scripts/with-throwaway-postgres.sh` y verlo fallar porque no existe. Comprueba:
  - el código de salida es el del comando (0 con `true`, 7 con `sh -c 'exit 7'`) y sin argumentos falla con un mensaje de uso;
  - `DATABASE_URL` apunta a `127.0.0.1` y a la base desechable aunque el entorno traiga otra, y la versión del servidor es la del compose;
  - dos ejecuciones simultáneas terminan bien;
  - la salida no contiene la contraseña ni una URL de conexión;
  - tras éxito, fallo, `SIGINT` y `SIGTERM` al grupo de procesos, `docker ps -aq` y `docker volume ls -q` son iguales que antes;
  - con un `docker` simulado cuyo `exec` falla siempre, termina con error en unos 60 s, con un mensaje claro, sin ejecutar el comando y sin restos;
  - con otra versión de `postgres` en una copia del compose usa esa, y sin imagen `postgres:` falla y nombra el fichero.

  Verificación: termina con código distinto de 0 (cubre "Throwaway database for the validation" y, de "Integration tests in the validation", "Database not available" y "PostgreSQL version bump").

- [x] 1.2 Crear `apps/api/scripts/with-throwaway-postgres.sh`, ejecutable, según design.md (decisiones 2 y 4 a 8), con comentarios en inglés y el estilo de `check-image.sh`. Verificación: el script de 1.1 termina con código 0.

## 2. Integración en `make ci`

- [x] 2.1 En el clon, añadir un test `*.int-spec.ts` que falle siempre (con formato, lint y tipos correctos, para que solo pueda fallar integración), ejecutar `make ci` con el `Makefile` actual y ver que termina con código 0: el fallo pasa inadvertido. Verificación: código 0 con el test roto presente (es la comprobación que debe cambiar en 2.2).
- [x] 2.2 Añadir al `Makefile` el objetivo `test-integration-ci` (con su texto de ayuda y en `.PHONY`) e incluirlo en `ci` entre `test` e `image-check`; `test-integration` no cambia. Verificación: con el test roto de 2.1, `make ci` termina con código distinto de 0 y sin contenedores restantes; `make help` lista el objetivo; `git diff` no muestra cambios en `test-integration` ni en `.github/` (cubre "Integration test fails", "Validation step fails" y "Makefile pipeline changes").

## 3. Documentación

- [x] 3.1 Actualizar `README.md`: fila **CI** de la tabla de componentes, comentario de `.github/workflows/` en el árbol, nodo de GitHub Actions del diagrama, los dos párrafos de "Integración continua" que citan integración, la tabla y la frase final de "Tareas con `make`" (añadir `make test-integration-ci`, sus diferencias con `make test-integration`, y que `make ci` necesita Docker pero no `.env`) y, si procede, la fila de `ci.yml` en "Estado actual". Verificación: ninguna frase dice que integración esté pendiente en CI, E2E y `pnpm audit` siguen descritos como previstos y `pnpm prettier --check README.md` pasa.
- [x] 3.2 Actualizar `CLAUDE.md` (Tooling: la descripción de `make ci`, que hoy dice que no ejecuta integración, el nuevo objetivo y el script) y revisar la cabecera del `Makefile`. En "Isolation harness" sigue siendo cierto que `make test` no los ejecuta: añadir solo que `make ci` sí. Verificación: `grep -n 'test-integration-ci' CLAUDE.md` lo encuentra, no queda ninguna frase que diga que `make ci` o `ci.yml` omiten integración y `pnpm prettier --check CLAUDE.md` pasa.

## 4. Comprobación de conjunto

- [x] 4.1 Con Docker activo, ejecutar `make ci` completo en un clon limpio con los cambios de este change, sin `.env` y con el entorno vacío salvo `HOME`, `PATH` y `CI=true`. Verificación: código 0, los tests de integración aparecen en la salida, `check-image.sh` termina con `all checks passed`, no aparece la contraseña y no quedan contenedores ni volúmenes nuevos; anotar la duración (cubre "Clean runner without configuration" y "Password not logged").
- [x] 4.2 En el clon, crear un `.env` ficticio con una `DATABASE_URL` inalcanzable y ejecutar `make test-integration-ci`. Verificación: código 0, el `.env` ficticio no cambia y el contenedor y el volumen de desarrollo tienen el mismo identificador y estado que antes (cubre "Development database untouched").
- [x] 4.3 Ejecutar `openspec validate add-integration-tests-to-ci --strict` y `make validate`. Verificación: sin errores.

## Workflow follow-up

Requieren push o llegan más adelante; no bloquean el archivado.

- Confirmar en el PR que el check `make ci` ejecuta integración y pasa, y comparar su duración con el límite de 15 minutos.
- Cuando existan los E2E (E2-1.8), incorporarlos a `make ci` en su propio change.
