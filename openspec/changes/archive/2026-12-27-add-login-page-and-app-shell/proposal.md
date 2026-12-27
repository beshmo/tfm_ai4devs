# Proposal

## Why

La API ya permite entrar, salir y caducar la sesión (E1-1.4, E1-1.5) y `apps/web` ya tiene cliente HTTP y aviso de sesión perdida (E1-1.6), pero la SPA solo pinta un `<main>` vacío: no se puede entrar en el diario. E1-1.7 cierra la historia E1-1 en la interfaz (RF-1, criterios 1 a 5) y deja el marco de pestañas sobre el que se construyen E5-1, E4-1 y el resto de historias.

## What Changes

- **Pantalla de acceso** con usuario y contraseña, sin alta, recuperación ni proveedores externos. Mensajes propios en español: credenciales incorrectas (sin decir si el usuario existe), bloqueo por intentos (`429`, con el tiempo de espera de `Retry-After`) y fallo de red o del servidor.
- **Comprobación de sesión al arrancar**: con sesión se abre el marco; sin ella (`401`), la pantalla de acceso; ante un fallo de red o `5xx`, un mensaje con "Reintentar", sin confundirlo con "sin sesión".
- **Marco de la aplicación** con cuatro pestañas (Diario, Tareas, Objetivos, Informe), cada una con su URL, y "Cerrar sesión" en todas. El contenido de las pestañas queda vacío.
- **Vuelta a la pantalla de acceso** al cerrar sesión o al perderla (`401`), con la caché de datos vacía. Si el cierre falla por red o servidor, la usuaria sigue dentro y ve un error: no se simula un cierre que no ha ocurrido.
- El cliente HTTP expone el tiempo de espera de `Retry-After` en sus errores.
- **Los esquemas zod del login pasan de `apps/api` a `packages/shared`** (`@diario/shared/contracts`), como preveía E1-1.4 para cuando la web los necesitara. `shared` gana un paso de compilación para que la API (CommonJS) y su imagen Docker puedan cargarlo. El comportamiento de la API no cambia.
- Dependencias nuevas en `apps/web`: `react-router` (el `Router` de la arquitectura §6.1) y `msw` (solo desarrollo; decisión de la propietaria en el backlog). `zod` pasa a ser también dependencia de `packages/shared`.

**Fuera de este change:** el contenido de las pestañas; el resumen de la cabecera (E1-3); `ToastHost`, `LoadingState` y `LoadError` comunes (E5-1.4); la comprobación de 360 px, tema y navegadores (E1-2); tests E2E (E2-1.8); cualquier cambio de comportamiento o de contrato de la API.

No hay cambios **BREAKING**.

## Capabilities

### New Capabilities

- `web-access`: acceso a la aplicación desde el navegador: pantalla de acceso, comprobación de sesión al arrancar, cierre y pérdida de sesión, y ausencia de datos de la sesión anterior.
- `app-shell`: marco común con las cuatro pestañas, sus direcciones y "Cerrar sesión" visible en todas.

### Modified Capabilities

- `web-http-client`: los errores de límite de intentos llevan el tiempo de espera indicado por la API.
- `web-skeleton`: el requisito del paquete compartido deja de excluir a la API: `web` y `api` consumen los mismos contratos.

## Impact

- **`apps/web`**: `src/app/` (sesión, marco, rutas, estilos base), `src/api/` (funciones de `auth`, `Retry-After`), `src/test/` (servidor MSW), `package.json`.
- **`packages/shared`**: `src/contracts/`, `package.json` (`exports`, `files`, `build`), `tsconfig.build.json`; desaparece `src/index.ts`, que contradecía `monorepo-structure` (sin índice raíz).
- **`apps/api`**: solo cambia de dónde se importan los esquemas; `Dockerfile` compila `shared` antes que la API.
- **Tooling**: `Makefile`, script `test` de la raíz, reglas de límites en `eslint.config.mts`, `pnpm-lock.yaml`.
- **Documentación**: `CLAUDE.md`, `README.md` (tabla de `make`), `docs/arquitectura.md` (§6.1 y §7) y ADR-0002.
