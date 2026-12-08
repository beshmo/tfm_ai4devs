# container-images Specification

## Purpose

Define las garantías que cumplen las imágenes Docker de `api` y `web`: construcción multi-etapa, contenido mínimo en ejecución y ausencia de secretos.

## Requirements

### Requirement: Multi-stage builds

Cada imagen (`api`, `web`) SHALL construirse con un Dockerfile multi-etapa en el que la etapa final no contiene la toolchain de build ni las dependencias de desarrollo.

#### Scenario: No development tooling in the final image

- **WHEN** se construye la imagen `api` y se inspecciona su sistema de ficheros
- **THEN** no contiene `typescript`, `@nestjs/cli` ni el código fuente `src/`

#### Scenario: Web image only serves static assets

- **WHEN** se construye la imagen `web`
- **THEN** la etapa final solo contiene nginx, su configuración y los estáticos compilados, sin `node` ni `node_modules`

### Requirement: Build from repository root

Las imágenes SHALL poder construirse con el contexto en la raíz del monorepo, incluyendo `@diario/shared` y usando el lockfile con `--frozen-lockfile`.

#### Scenario: Reproducible build

- **WHEN** se ejecuta `docker build -f apps/api/Dockerfile .` desde un clon limpio
- **THEN** la construcción termina sin acceso a ficheros fuera del repositorio y sin modificar `pnpm-lock.yaml`

### Requirement: Non-root runtime

Las imágenes finales SHALL ejecutar su proceso con un usuario sin privilegios.

#### Scenario: Process user

- **WHEN** se arranca un contenedor de `api` o `web`
- **THEN** el proceso principal no se ejecuta como `root`

### Requirement: No secrets in images

Las imágenes SHALL NOT contener secretos ni contraseñas del seed; toda la configuración sensible se recibe por variables de entorno en ejecución.

#### Scenario: Secrets absent from layers

- **WHEN** se inspeccionan el historial y las variables `ENV` de las imágenes
- **THEN** no aparecen `DATABASE_URL`, `SESSION_SECRET` ni contraseñas de seed

### Requirement: Single origin for the browser

La imagen `web` SHALL incluir el `nginx.conf` de `apps/web`, que sirve la SPA con fallback a `index.html` y reenvía `/api` a `api`, de modo que el navegador use un único origen.

#### Scenario: SPA route fallback

- **WHEN** se solicita una ruta de cliente como `/tasks` a `web`
- **THEN** la respuesta es `index.html` con estado 200

#### Scenario: API proxy

- **WHEN** se solicita `GET /api/health` a `web`
- **THEN** la petición se reenvía a `api` y se devuelve su respuesta
