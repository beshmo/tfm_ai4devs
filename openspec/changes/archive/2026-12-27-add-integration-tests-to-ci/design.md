# Design

## Context

Motivación en proposal.md. Estado comprobado el 2026-12-27:

- `make test-integration` depende de `db-up`, que usa `--env-file .env`, y el compose exige con `:?` variables de todos los servicios: sin `.env` no arranca. Además usa el contenedor y el volumen de desarrollo.
- `apps/api/test/integration/database.ts` da prioridad a `DATABASE_URL` del entorno sobre el `.env`. Con esa variable basta: `SESSION_SECRET` y las contraseñas del _seed_ se generan al azar si faltan.
- **Prototipo probado en un clon limpio, fuera del repositorio**, sin `.env`, con `env -i` y `CI=true` (Docker 29, 4 núcleos, imagen de PostgreSQL ya descargada):

  | Medida                                             | Resultado                              |
  | -------------------------------------------------- | -------------------------------------- |
  | `make ci` completo con integración                 | código 0, 2 min 53 s                   |
  | Solo el paso de integración                        | 41 s; 10 suites y 50 tests, todos bien |
  | Arrancar y borrar PostgreSQL                       | 3,5 s                                  |
  | Test roto, Ctrl-C o `SIGTERM` al grupo de procesos | código distinto de 0, sin restos       |
  | PostgreSQL que nunca está listo (simulado)         | falla a los 60 s, sin restos           |

- **No comprobado**: la duración en un runner de GitHub, donde `ci.yml` todavía no se ha ejecutado.

## Goals / Non-Goals

**Goals:**

- Un único camino para integración en `make ci`, idéntico en local y en CI.
- Que ejecutar `make ci` en local no pueda tocar los datos de desarrollo.

**Non-Goals:**

- Sustituir `make test-integration`, que sigue siendo el comando del día a día.
- Preparar nada para E2E: se decidirá con E2-1.8.

## Decisions

1. **Contenedor propio lanzado por un script**, no `services:` de GitHub Actions ni el compose. `services:` solo existiría en CI, así que `make ci` dejaría de ser igual en local y habría configuración en el YAML. Un segundo fichero compose, o el actual con variables ficticias, añade nombres de proyecto y variables ajenas a los tests. Testcontainers sería una dependencia nueva y obligaría a cambiar `globalSetup`.
2. **El script envuelve un comando**: `with-throwaway-postgres.sh <comando> [args...]` arranca PostgreSQL, ejecuta el comando con `DATABASE_URL` en el entorno y sale con su código. Así se prueban el arranque, el código de salida y la limpieza con comandos triviales, sin lanzar Jest. `DATABASE_URL` se sobrescribe siempre, aunque ya exista.
3. **Objetivo `test-integration-ci`**, incluido en `ci` después de `test` y antes de `image-check`: lo más rápido falla primero.
4. **Aislamiento:** nombre `diario-ci-postgres-<aleatorio>`, puerto libre elegido por Docker (`-p 127.0.0.1::5432`) y datos en `--tmpfs`, sin ningún volumen. El punto de montaje del `--tmpfs` depende de la versión mayor de la imagen (`/var/lib/postgresql/data` si es menor que 18, `/var/lib/postgresql` desde la 18), porque con la ruta fija `/var/lib/postgresql/data` `postgres:18-alpine` no arranca y se incumpliría el escenario "PostgreSQL version bump".
5. **Contraseña** de 24 bytes de `/dev/urandom` en hexadecimal (no necesita escaparse en la URL). Se pasa a Docker por nombre de variable (`-e POSTGRES_PASSWORD`), no como argumento, y el script no usa `set -x` ni imprime la URL.
6. **Espera de 60 s como máximo** con `pg_isready -h 127.0.0.1` dentro del contenedor. Debe ser por TCP: durante la inicialización, la imagen arranca un servidor temporal que solo escucha en el socket Unix y daría un falso "listo". Al agotarse, muestra un mensaje y las últimas líneas del log del contenedor.
7. **Limpieza** con `trap ... EXIT` y `docker rm -f -v` por nombre; `INT` y `TERM` salen con 130 y 143 y pasan por el mismo `EXIT`. El `trap` se registra antes de `docker run`. Un segundo Ctrl-C o `SIGTERM` muy seguido interrumpía el borrado, e ignorar las señales no bastaba (probablemente el CLI de Docker vuelve a capturarlas), así que `docker rm` se lanza con `setsid -w`, fuera del grupo de procesos (medido: 0 de 30 intentos con restos); sin `setsid` (macOS) se borra igualmente, pero en ese caso puede quedar el contenedor.
8. **Versión de PostgreSQL leída del compose** con `sed`, como `ci.yml` lee las de Node y pnpm. Si no encuentra exactamente una imagen `postgres:`, falla y nombra el fichero. No hay copia que sincronizar.
9. **`ci.yml` no cambia, tampoco `timeout-minutes: 15`**: es unas cinco veces lo medido en local. Se revisará con el tiempo real del primer PR.

## Risks / Trade-offs

- [`SIGKILL` o un corte de Docker no ejecutan el `trap`] → puede quedar un contenedor, sin datos en disco; se localiza con `docker ps -a --filter name=diario-ci-postgres` y se borra a mano.
- [Un `SIGTERM` enviado solo a `make` o al script, no al grupo de procesos, se atiende cuando Jest termina] → medido: unos 30 s después, sin restos. Ctrl-C llega a todo el grupo y es inmediato. Se acepta para no complicar el script.
- [La contraseña es visible con `docker inspect` mientras vive el contenedor] → base vacía, de un solo uso y solo en `127.0.0.1`.
- [En el runner hay que descargar la imagen de Docker Hub en cada ejecución, con sus límites y caídas] → el job falla con el error de Docker y se relanza; `make ci` ya descarga la imagen de Node del mismo registro.
- [Cada PR tarda unos 40 s más en local; en el runner puede ser más] → se acepta por lo que cubre.
- [El puerto en `127.0.0.1` no sirve con un Docker remoto (`DOCKER_HOST`)] → no soportado; el compose de desarrollo tiene la misma limitación.

## Migration Plan

Sin migración. El primer PR de esta rama estrena `ci.yml` ya con integración. Reversión: quitar `test-integration-ci` de la lista de `ci`.
