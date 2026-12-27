# Design

## Context

Motivación en proposal.md. Estado comprobado el 2026-12-27:

- `make ci` encadena `install validate build test image-check`. `images.yml` es el único workflow que construye el proyecto y no ejecuta validaciones.
- Node (`22.22.1`) y pnpm (`12.21.0`) solo se declaran como `ARG` en los Dockerfiles de `api` y `web`. `package.json` no tiene `packageManager` ni `engines`, y no hay `.nvmrc`.
- **Entorno limpio**: en un clon nuevo, con el entorno vacío (`env -i`, sin `.env`, `DATABASE_URL` ni `SESSION_SECRET`) y `CI=true`, `make install validate build test` termina con código 0 en unos 80 s. `prisma generate` no necesita `DATABASE_URL`, los tests `unit` y `contract` no leen un `.env` y `prepare` (husky) solo configura `core.hooksPath` del clon.
- **`make ci` completo**: pasa en local, en un clon limpio con Docker activo, incluido `check-image.sh`. **No comprobado**: `check-image.sh` en un runner de GitHub, donde todavía no se ha ejecutado; `images.yml` sí construye la misma imagen `api` con éxito en `ubuntu-latest` (ejecución 52112055343).
- `ubuntu-latest` (Ubuntu 24.04) incluye GNU Make 4.3, Docker 28 y Buildx, según el inventario de `actions/runner-images`.

## Goals / Non-Goals

**Goals:**

- Un único job que prepara las herramientas y ejecuta `make ci`; el `Makefile` es la única definición de los pasos.
- Ninguna copia nueva de las versiones de Node y pnpm.

**Non-Goals:**

- Condicionar `images.yml` al resultado de la validación.
- Paralelizar los pasos o repartirlos en varios jobs.
- Completar el pipeline previsto en `docs/arquitectura.md` §8.3 (integración, E2E, `pnpm audit`), que sigue siendo el objetivo.

## Decisions

1. **Workflow aparte (`ci.yml`), un job.** `images.yml` tiene otros disparadores y permisos. El job se llama `make ci`, que es el nombre del check. Alternativa descartada: un job por paso; duplicaría el `Makefile` y repetiría la instalación.
2. **Disparadores:** `pull_request` sin filtro de rama base (la petición es "cada PR") y `push` con `branches: [main]`. No se usa `pull_request_target`, que ejecutaría código del PR con permisos del repositorio.
3. **Versiones leídas de `apps/api/Dockerfile`.** Un paso extrae con `sed` los `ARG NODE_IMAGE` y `ARG PNPM_VERSION`, falla si alguno queda vacío y los pasa a las acciones. Alternativas descartadas: `packageManager` + `.nvmrc`, o literales en el YAML; ambas añaden otra copia que hay que sincronizar a mano con los Dockerfiles.
4. **Acciones fijadas por SHA**, resueltas con `git ls-remote --tags` y confirmadas como commits:

   | Acción               | Versión | SHA                                        |
   | -------------------- | ------- | ------------------------------------------ |
   | `actions/checkout`   | v7.0.1  | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
   | `pnpm/action-setup`  | v6.1.1  | `73e46992e05b19abd31f2f3c20e0e7370d762115` |
   | `actions/setup-node` | v7.2.0  | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` |

   `checkout` es la misma que en `images.yml`. El tag de `pnpm/action-setup` es anotado: el SHA es el del commit, no el del objeto tag. Alternativa descartada: `pnpm/setup`, que instala pnpm y Node en un paso, pero ejecuta su propio `pnpm install`, que `make ci` ya hace.

5. **Orden y caché:** `checkout` → leer versiones → `pnpm/action-setup` → `actions/setup-node` con `cache: pnpm` (necesita `pnpm` ya en el `PATH`) → `make ci`.
6. **Concurrencia:** grupo `ci-${{ github.event.pull_request.number || github.run_id }}` con `cancel-in-progress: true`. En `main` cada ejecución tiene su propio grupo. Alternativa descartada: agrupar por `github.ref` y desactivar la cancelación en `main`; GitHub solo mantiene una ejecución pendiente por grupo, así que con varios merges seguidos cancelaría las intermedias.
7. **Mínimo privilegio:** `permissions: contents: read` y `persist-credentials: false` en `checkout`, porque el job ejecuta código del PR y no necesita git autenticado.
8. **`timeout-minutes: 15`:** margen amplio sobre los 80 s medidos más la construcción de la imagen (menos de 1 min en `images.yml`, con caché).

## Risks / Trade-offs

- [La imagen `api` se construye dos veces por cambio: en `images.yml` y en `make ci`] → se acepta: cuesta poco y mantiene `make ci` idéntico en local y en CI. En `ci.yml` se construye sin la caché de capas de `images.yml`.
- [`images.yml` es independiente: un push a `main` publica las imágenes aunque `make ci` falle] → se acepta en este change. Se mitiga exigiendo el check antes del merge (ver Migration Plan).
- [Un check en rojo no impide el merge: el ruleset de `main` exige PR, pero ningún check] → ajuste manual posterior de la propietaria.
- [`jsdom` 31 pide Node `^22.22.2` y el Dockerfile fija `22.22.1`] → hoy es solo un aviso de pnpm y los tests pasan. Subir la versión es otro change; `ci.yml` la tomará del Dockerfile.
- [Si cambia el formato de los `ARG` del Dockerfile, el `sed` no encuentra la versión] → el paso falla con un mensaje explícito, no usa otra versión en silencio.
- [Dependabot solo vigila `npm`: los SHA de las acciones no se actualizan solos] → igual que hoy en `images.yml`; se actualizan a mano.
- [`make ci` no cubre los tests de integración ni el aislamiento entre usuarios] → siguen siendo manuales (`make test-integration`); se documenta para que un check en verde no se interprete de más.

## Migration Plan

1. Subir la rama y abrir el PR, con permiso de la propietaria: el propio PR estrena el workflow.
2. Cuando el check haya pasado una vez, la propietaria puede añadir `make ci` como check obligatorio en el ruleset de `main` (manual, fuera de este change).

Reversión: borrar `ci.yml`. Si el check ya es obligatorio, quitarlo antes del ruleset para no bloquear los PR.
