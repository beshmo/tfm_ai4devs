# Design

## Context

`apps/web` y `packages/shared` solo contienen un `package.json` mínimo y carpetas vacías (`src/app`, `src/api`, `src/features`, `src/shared`; `kernel`, `contracts`). La API ya expone `GET /api/health` bajo el prefijo `/api` y compose solo tiene `postgres`. La arquitectura fija React + Vite, TanStack Query (D-7), nginx como servidor de la SPA y proxy de `/api` en compose (D-1, §8.1: navegador en `localhost:8080`, `api` en `:3000`). El tooling raíz (ESLint plano, Prettier, `make validate`/`ci`) hoy solo ejecuta typecheck y build de la API. Ver proposal.md para la motivación.

## Goals / Non-Goals

**Goals:**

- Que E1-1.7 solo tenga que escribir pantallas: cliente, caché y aviso de sesión ya existen y están probados.
- Misma topología de mismo origen en desarrollo y en compose.
- `apps/web` integrada en `make validate`, `make build`, `make test` y en el hook `pre-commit`.

**Non-Goals:**

- Pantallas, enrutado, tema o diseño visual (E1-1.7 y épicas posteriores).
- `Dockerfile` de `web` y `migrate-seed` (`add-container-images-compose-ci`).
- Contratos zod y `kernel` de `shared`; solo se deja el paquete consumible.

## Decisions

1. **Cliente HTTP como fábrica con dependencias inyectadas.** `createApiClient({ queryClient, fetch? })` devuelve `request` y `onSessionLost(listener)` (devuelve la función de baja). Sin estado global de módulo: los tests de Vitest crean su propio `QueryClient` y un `fetch` falso, y `App` instancia un único cliente. Alternativa descartada: interceptor global de `window.fetch`, difícil de probar y frágil.
2. **El `401` se trata en el cliente, no en TanStack Query.** El cliente llama a `queryClient.clear()` y luego notifica a los suscriptores; así no depende de que cada consulta configure `onError`. `AuthGate` (E1-1.7) se suscribe y muestra `LoginPage`. Alternativa: `QueryCache.onError` global; reparte la lógica entre dos sitios y no cubre mutaciones sin cache.
3. **Excepción para el inicio de sesión.** `POST /auth/login` con `401` es «credenciales incorrectas» (E1-1.7 exige un error de acceso que no distingue causa), no «sesión perdida»; el cliente no emite aviso para esa ruta. El resto de `401`, incluido `GET /auth/me` al arrancar, sí lo hace (ahí el aviso es inocuo: el shell ya muestra la pantalla de acceso). Se registra aquí porque el DoD dice «cualquier `401`».
4. **Errores tipados.** `ApiError { status, code, message, details? }` a partir del esquema `Error`; `NetworkError` para fallos de red. Cuerpos no JSON o vacíos no rompen el cliente.
5. **Mismo origen también en desarrollo.** `vite.config.ts` define `server.proxy` de `/api` a `http://localhost:3000`, de modo que el código nunca usa URLs absolutas ni `VITE_API_URL`, y el bundle no lleva configuración de entorno.
6. **Vite + Vitest en la misma configuración, entorno `jsdom`.** `@testing-library/react` con matchers de `@testing-library/jest-dom`. Lógica pura sin DOM, como pide ADR-0002. Alternativa: `happy-dom`, más rápido pero menos fiel; no compensa a esta escala.
7. **`packages/shared` consumido como fuente TypeScript.** Sin paso de build propio: `exports` apunta a `src/index.ts`, Vite lo compila para `web`; para `api` se mantiene lo que ya funcione con Nest (no se toca `api` en este change salvo que el typecheck lo exija). Riesgo y alternativa en la sección siguiente.
8. **nginx.** `location /api/` con `proxy_pass http://api:3000` (sin cortar el prefijo), `location /` con `try_files $uri /index.html`, caché larga solo para `/assets/`, `index.html` sin caché, y cabeceras `X-Content-Type-Options`, `Referrer-Policy` y `X-Frame-Options`. Sin CORS. Como en DOKS el Ingress enruta `/api` y este `proxy_pass` solo se usa en compose, el fichero es el mismo en ambos. Una ruta inexistente bajo `/api` no cae en el fallback porque `location /api/` tiene prioridad.
9. **Compose.** Servicio `api` (imagen construida con `apps/api/Dockerfile`, sin `ports`, `expose: 3000`, `DATABASE_URL` desde `.env`, healthcheck sobre `/api/health`) y `web` (build de `apps/web/Dockerfile`, `ports: 8080:8080`, `depends_on: api: service_healthy`). `migrate-seed` y su `depends_on` los añade el otro change. Alternativa: publicar también `api:3000` para depurar; se descarta para que el único origen sea el real.

## Risks / Trade-offs

- [`web` no puede construirse en compose hasta que exista su Dockerfile (otro change)] → el grupo de compose es el último; las pruebas del `nginx.conf` pueden hacerse antes con `nginx` en un contenedor temporal.
- [`shared` como fuente puede chocar con CommonJS de `api` si algún día la API lo importe] → hoy nadie lo importa desde `api`; cuando una historia lo necesite se decide entonces (compilar a CJS/ESM dual) y se anota en ADR-0002.
- [Interacción con `make ci` y el hook `pre-commit`: más lento al añadir Vitest] → aceptable; sin Docker.
- [La excepción de `login` (decisión 3) se separa de la letra del DoD] → se cubre con un escenario explícito del spec y se confirma con la propietaria al revisar el change.
- [ESLint actual usa `globals.browser` en todo y reglas para TS, sin reglas de React] → se añade `eslint-plugin-react-hooks` solo a `apps/web`; no se amplía el resto del repo.

## Open Questions

- Versión exacta de React, Vite y Vitest: se fija al aplicar según compatibilidad con Node y con TypeScript 6 del monorepo.
