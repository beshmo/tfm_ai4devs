# Proposal

## Why

`apps/web` y `packages/shared` son hoy carpetas vacías con un `package.json` sin dependencias, de modo que ninguna historia de interfaz (E1-1.7 y las épicas posteriores) puede empezar. E1-1.6 deja el esqueleto de la SPA, el cliente HTTP único que centraliza el tratamiento de `401` (RF-1, RF-2) y la topología de mismo origen (D-1) que evita CORS y permite `SameSite=Strict`.

## What Changes

- Aplicación React + Vite en `apps/web` con TanStack Query, Vitest y React Testing Library, y los scripts `dev`, `build`, `test`, `typecheck`.
- Cliente HTTP único (`apps/web/src/api`): ante cualquier `401` vacía la caché de TanStack Query y emite el aviso de sesión perdida al que se suscribirá `AuthGate` (E1-1.7).
- `apps/web/nginx.conf`: sirve la SPA con fallback a `index.html` y redirige `/api` a la API.
- Servicios `api` y `web` en `deploy/compose/docker-compose.yml`, publicados bajo un único origen (`localhost:8080`).
- `packages/shared` pasa a ser un paquete TypeScript consumible por `web` y `api` (sin contenido de dominio todavía).
- Objetivos de `Makefile` y comandos en `CLAUDE.md` para `apps/web`, con CI (`make ci`) cubriéndolos.

**Fuera de este change:** `Dockerfile` de `web`, `migrate-seed` y el workflow de imágenes (`add-container-images-compose-ci`); `LoginPage`, `AuthGate` y `AppShell` (E1-1.7); `SessionGuard` y los endpoints de `auth` (E1-1.4, E1-1.5); contratos zod y `kernel` de `shared` (los aporta cada historia que los necesita).

No hay cambios **BREAKING**.

## Capabilities

### New Capabilities

- `web-skeleton`: aplicación web arrancable, construible y con su infraestructura de pruebas, sin lógica de negocio.
- `web-http-client`: punto único de acceso HTTP del frontend y su respuesta ante la pérdida de sesión.
- `same-origin-serving`: la SPA y `/api` se sirven bajo el mismo origen en `docker compose`, con fallback de rutas de la SPA.

### Modified Capabilities

<!-- Ninguna. -->

## Impact

- Archivos nuevos: `apps/web/**` (config de Vite/Vitest/TS, `src/`, `nginx.conf`); se modifican `packages/shared/package.json`, `deploy/compose/docker-compose.yml`, `Makefile`, `CLAUDE.md`, `pnpm-lock.yaml`.
- Dependencias nuevas: `react`, `react-dom`, `@tanstack/react-query`, `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom`, `@testing-library/react`.
- **Coordinación**: el DoD «`docker compose up` sirve la SPA» necesita el `Dockerfile` de `web` de `add-container-images-compose-ci` (tareas 3.x); ese change necesita a su vez el `nginx.conf` de este. Se aplican en ese orden: grupos 1 a 3 de este change, tareas 3.x del otro, grupo 4 de este.
- Seguridad (OWASP): A05 (cabeceras de seguridad básicas en nginx, sin CORS abierto), A07 (sesión perdida deja la interfaz sin datos de la usuaria en caché), A02 (sin secretos en el bundle: la URL de la API es relativa).
