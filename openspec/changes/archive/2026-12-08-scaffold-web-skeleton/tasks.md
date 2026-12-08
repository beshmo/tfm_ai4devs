# Tasks

## 1. Andamiaje de `apps/web` y `packages/shared`

- [x] 1.1 Preparar la rama `feature/web-skeleton` desde `main` y verificar que `add-container-images-compose-ci` no ha tocado `apps/web` (`git status` limpio). Verificación: `git branch --show-current` devuelve la rama.
- [x] 1.2 Convertir `packages/shared` en paquete consumible (`exports` a `src/index.ts`, `tsconfig` que extiende `tsconfig.base.json`, un `index.ts` vacío con comentario de propósito). Verificación: `pnpm --filter @diario/shared typecheck` pasa.
- [x] 1.3 Configurar `apps/web`: dependencias (React, Vite, TanStack Query, Vitest, jsdom, React Testing Library, `jest-dom`), `tsconfig`, `vite.config.ts` con `server.proxy` de `/api` y scripts `dev`, `build`, `test`, `typecheck`; `index.html` y `src/app/main.tsx` mínimo con `QueryClientProvider`. Verificación: `pnpm install` actualiza el lockfile y `pnpm --filter @diario/web build` termina con un `dist/index.html`.
- [x] 1.4 Escribir primero una prueba de humo (monta `App` con RTL y comprueba que renderiza) y verla fallar; después hacerla pasar. Verificación: `pnpm --filter @diario/web test` falla antes y pasa después.
- [x] 1.5 Integrar con el tooling: reglas de ESLint de React solo para `apps/web`, `make typecheck`/`build`/`test` incluyen `@diario/web`, `pnpm test` raíz lo ejecuta, `lint-staged` cubre `*.tsx`. Verificación: `make validate build test` pasa y una errata de tipos en `apps/web` hace fallar `make validate`.
- [x] 1.6 Actualizar `CLAUDE.md` (estado del proyecto y comandos de `apps/web`) y quitar el aviso «`apps/web` still has no scripts». Verificación: cada comando documentado se ejecuta tal cual.

## 2. Cliente HTTP único

- [x] 2.1 Escribir primero las pruebas de Vitest con `fetch` falso y `QueryClient` propio, y comprobar que fallan: `401` con cuerpo y sin cuerpo vacía la caché y emite el aviso una vez; baja de suscriptor; `401` de `/auth/login` no emite aviso; `400` con `VALIDATION_ERROR` llega como `ApiError` sin tocar la caché; fallo de red como `NetworkError`; peticiones relativas a `/api` con cookies. Verificación: la suite falla por ausencia del módulo.
- [x] 2.2 Implementar `createApiClient`, `ApiError` y `NetworkError` en `apps/web/src/api`, y crear una única instancia en `src/app`. Verificación: la suite de 2.1 pasa.
- [x] 2.3 Prueba de integración ligera: un componente con `useQuery` sobre el cliente pierde sus datos al llegar un `401`. Verificación: la prueba pasa y verifica que `queryClient.getQueryData` queda vacío.

## 3. `nginx.conf` y mismo origen

- [x] 3.1 Escribir primero un script de comprobación (`apps/web/scripts/check-nginx.sh`) que lance nginx en un contenedor temporal con el `nginx.conf` y un `index.html` de prueba, y compruebe: `/` y `/tasks` devuelven `index.html` con 200, `/api/health` llega al upstream simulado, una ruta inexistente bajo `/api` no devuelve `index.html`, no hay cabeceras CORS. Verificación: el script falla sin `nginx.conf`.
- [x] 3.2 Crear `apps/web/nginx.conf` (decisión 8). Verificación: el script de 3.1 pasa; `nginx -t` sobre el fichero termina bien.

## 4. Servicios `api` y `web` en compose

- [x] 4.1 Requisito previo: verificar que `add-container-images-compose-ci` tiene hecha su tarea 3.2 (`apps/web/Dockerfile`); si no, parar y avisar. Verificación: existe `apps/web/Dockerfile` y `docker build -f apps/web/Dockerfile .` termina.
- [x] 4.2 Añadir los servicios `api` (sin `ports`, healthcheck) y `web` (`8080:8080`, `depends_on: api: service_healthy`) a `deploy/compose/docker-compose.yml`, sin escribir contraseñas en el repo. Verificación: `docker compose --env-file .env -f deploy/compose/docker-compose.yml config` valida y solo `web` publica puerto.
- [x] 4.3 Comprobar el DoD de extremo a extremo. Verificación: tras `docker compose up --build -d`, `curl -i localhost:8080/` da 200 con la SPA, `curl localhost:8080/api/health` da `{"status":"ok"}` sin cabeceras CORS y `curl localhost:8080/tasks` da `index.html`.
- [x] 4.4 Documentar en `CLAUDE.md` y README (español) cómo levantar el entorno y el origen publicado, y añadir objetivos `make` para `compose-up`/`compose-down`. Verificación: `make help` los lista y los comandos documentados funcionan tal cual.

## Workflow follow-up

- Revisar la excepción de `login` (decisión 3 del diseño) con la propietaria antes de aplicar.
- Archivar el change tras `/opsx:verify` y los requisitos de revisión del proyecto.
