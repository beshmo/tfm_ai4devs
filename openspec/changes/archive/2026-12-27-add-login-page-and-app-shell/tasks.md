# Tasks

Cada bloque sigue TDD: primero los tests, se ven fallar (evidencia en la descripción del commit o de la PR) y después el código. `domain/` y `application/` de `apps/api` no cambian y siguen sin importar `@nestjs/*` ni `@prisma/client` (`pnpm eslint .` lo comprueba). Las contraseñas de `demo` y `demo2` nunca se escriben: los tests de la web usan valores inventados contra una API simulada.

## Trazabilidad

| Origen                                                                                                  | Tareas                       |
| ------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Historia E1-1, criterio 1: entrar lleva a Diario con las cuatro pestañas                                | 5.1, 5.2, 5.3, 6.1 (a), 6.2  |
| Historia E1-1, criterio 2: contraseña incorrecta, mensaje que no indica si el usuario existe, sin datos | 4.1, 4.3 (a, b), 4.4         |
| Historia E1-1, criterio 3: sin alta, recuperación ni proveedores externos                               | 4.3 (c), 4.4                 |
| Historia E1-1, criterio 4 (lado interfaz): "Cerrar sesión" en las cuatro pestañas y vuelta al acceso    | 5.1 (d), 6.1 (b, c, d), 6.2  |
| Historia E1-1, criterio 5 (lado interfaz): un `401` devuelve a la pantalla de acceso                    | 3.1, 3.3 (c), 3.4, 6.1 (e)   |
| Historia E1-1, criterio 7 (lado interfaz): sin datos de otra usuaria al cambiar de sesión               | 6.1 (f, g), 6.2              |
| DoD E1-1.7: tests de componentes escritos antes, uno por criterio                                       | 3.3, 4.3, 5.1, 6.1           |
| DoD E1-1.7: textos en español (RNF-10) y formulario usable solo con teclado                             | 4.1, 4.3 (d, e, f), 5.1, 7.2 |
| DoD común, contrato: esquema zod en `packages/shared`                                                   | 1.1 a 1.6                    |
| OWASP (ADR-0002)                                                                                        | Análisis OWASP, 7.4          |

## Análisis OWASP Top 10 aplicado a este change

- **A01 Broken Access Control**: ocultar pestañas en la SPA no es un control de acceso; quien protege es la API (`SessionGuard`). La interfaz no enseña el marco hasta confirmar la sesión, y vacía los datos al salir, al perder la sesión y al entrar.
- **A02 Cryptographic Failures**: la contraseña viaja solo en el cuerpo del `POST` al mismo origen, nunca en la URL, en `localStorage` ni en registros; la SPA no toca la cookie `HttpOnly`.
- **A03 Injection**: React escapa los textos; sin `dangerouslySetInnerHTML`; el `message` de la API no se muestra.
- **A04 Insecure Design**: un fallo de red no se toma por "sin sesión" y un cierre fallido no se presenta como cierre; la caducidad la decide el servidor, sin temporizador en el cliente.
- **A05 Security Misconfiguration**: mismo origen, sin CORS; la imagen de la API sigue sin fuentes ni herramientas de desarrollo tras añadir `shared` (`check-image.sh`).
- **A06 Vulnerable and Outdated Components**: dependencias nuevas justificadas (`react-router`; `msw`, solo desarrollo); `zod` ya estaba en el lockfile. Se ejecuta `pnpm audit`.
- **A07 Identification and Authentication Failures**: mensaje idéntico para usuario inexistente y contraseña incorrecta; bloqueo `429` explicado sin revelar si el usuario existe (la API bloquea igual a los dos); sin alta ni recuperación; compatible con gestores de contraseñas.
- **A08 Software and Data Integrity Failures**: lockfile actualizado y `--frozen-lockfile` en CI e imágenes; la respuesta de `me` y `login` se valida con el contrato.
- **A09 Security Logging and Monitoring Failures**: sin cambios en la API, que ya registra los fallos; la SPA no escribe credenciales en la consola.
- **A10 SSRF**: no aplica. Sin parámetro de retorno tras el login, tampoco hay redirección abierta.

## 1. Contratos del login en `packages/shared` (decisión 6)

- [x] 1.1 Confirmar que se trabaja en `feature/add-login-page-and-app-shell`. Cambiar los tests antes que el código: `apps/api/src/interface/auth/auth-contracts.spec.ts` importa de `@diario/shared/contracts` sin cambiar sus casos, y `apps/web/src/shared-package.test.ts` importa `LoginRequestSchema` y `UserSchema` del mismo sitio y valida un caso correcto y otro incorrecto. Verificación: los dos fallan porque el punto de entrada no existe.
- [x] 1.2 Crear `packages/shared/src/contracts/auth.ts` (el contenido de `auth-contracts.ts`, sin el comentario de seguimiento) y `contracts/index.ts`; borrar `src/index.ts` y el `.gitkeep` de `contracts/`. Añadir `tsconfig.build.json` y, en `package.json`, `build`, `exports["./contracts"]`, `typesVersions`, `files: ["dist"]` y `zod` con el rango de la API; quitar `"type": "module"`. Verificación: `pnpm --filter @diario/shared build` deja `dist/contracts/index.js` y `index.d.ts`, y su `typecheck` pasa.
- [x] 1.3 Añadir `@diario/shared` como `workspace:*` a las dependencias de `apps/api`, importar los esquemas en `auth.controller.ts` desde `@diario/shared/contracts` y borrar `apps/api/src/interface/auth/auth-contracts.ts`. Verificación: 1.1 en verde; `pnpm --filter @diario/api test` en verde sin tocar otras aserciones; `git grep "LoginRequestSchema ="` da un único resultado, en `packages/shared`.
- [x] 1.4 Compilar `shared` siempre antes: objetivo `build-shared` en el `Makefile` como dependencia de `typecheck`, `build`, `test-unit`, `test-contract`, `test-integration`, `test-integration-ci` y `start-dev`; script `test` de la raíz; `clean` borra `packages/shared/dist` y `apps/web/dist`. Verificación: tras `rm -rf packages/shared/dist`, funcionan por separado `make typecheck`, `make build` y `pnpm test`.
- [x] 1.5 En `apps/api/Dockerfile`, copiar `tsconfig.base.json` y compilar `@diario/shared` antes que la API. Ampliar antes `apps/api/scripts/check-image.sh` con dos comprobaciones: `require("@diario/shared/contracts")` funciona dentro de la imagen y `node_modules/@diario/shared/src` no existe. Verificación: la comprobación nueva falla con la imagen de `main` y `make image-check` pasa al final.
- [x] 1.6 Ampliar `apps/api/test/layer-boundaries.spec.ts`: importar `zod` o `@diario/shared/contracts` se rechaza en `domain` y `application`; importar `@diario/shared/contracts` se rechaza en `infrastructure` y se admite en `interface`; los casos de `@nestjs/*` y `@prisma/client` siguen igual. Verlo fallar y ampliar `eslint.config.mts` (cada bloque repite sus patrones, porque la última configuración sustituye a la anterior). Verificación: el test y `pnpm eslint .` pasan.
- [x] 1.7 Documentar cómo se consume `shared`: `CLAUDE.md` (los contratos ya están en `packages/shared`, `build-shared`, quién lo necesita), `README.md` (filas `make build` y `make test`), `docs/arquitectura.md` §7 y una nota en ADR-0002, que el diseño de `scaffold-web-skeleton` dejó pendiente. Verificación: `pnpm prettier --check .` pasa y los comandos documentados funcionan tal cual.

## 2. Cliente HTTP: tiempo de espera y funciones de `auth`

- [x] 2.1 Ampliar `apps/web/src/api/client.test.ts`: `429` con `Retry-After: 900` → `ApiError` con `retryAfterSeconds` 900 y sin aviso de sesión perdida; sin cabecera, con texto, negativo, decimal o fecha HTTP → `undefined`. Verificación: falla porque la propiedad no existe.
- [x] 2.2 Añadir `retryAfterSeconds` a `ApiError` y leerlo en `createApiClient`. Verificación: 2.1 y los tests anteriores del cliente en verde.
- [x] 2.3 Añadir `msw` (desarrollo) y `react-router` a `apps/web`, y el servidor de pruebas en `src/test/` con `onUnhandledRequest: "error"`, arrancado en `setup.ts`. Escribir `src/api/auth.test.ts` con MSW: `login` envía `{ username, password }` y devuelve la usuaria; `logout` acepta `204`; `fetchCurrentUser` devuelve la usuaria y admite `signal`; un `200` que no cumple `UserSchema` rechaza. Verificación: falla porque `auth.ts` no existe; `pnpm-workspace.yaml` no cambia.
- [x] 2.4 Implementar `src/api/auth.ts` y exportarlo en `src/api/index.ts`. Verificación: 2.3 en verde.

## 3. Estado de sesión y `AuthGate` (criterio 5)

- [x] 3.1 Escribir `src/app/session/session-state.test.ts` (sin DOM) con las transiciones de la decisión 1: `401` al arrancar → `anonymous` sin aviso; otro fallo → `unavailable`; reintento → `checking`; sesión perdida en `authenticated` → `anonymous` con aviso; perdida con cierre en curso → sin aviso; repetida en `anonymous` → mismo estado; cierre fallido → `authenticated` con error. Verificación: falla porque el módulo no existe.
- [x] 3.2 Implementar `session-state.ts`. Verificación: 3.1 en verde.
- [x] 3.3 Escribir `src/app/session/AuthGate.test.tsx` con MSW y contenido de prueba en lugar de las pantallas reales: (a) respuesta retenida → "Cargando…" en `role="status"`, sin acceso ni marco; (b) `200` → marco, `401` → acceso sin aviso; (c) con el marco abierto, una petición del cliente recibe `401` → acceso con el aviso de caducidad, una sola vez aunque fallen varias a la vez; (d) `500`, `502` con HTML, fallo de red y `200` no válido → error con "Reintentar", sin acceso ni marco; (e) "Reintentar" con la API recuperada → marco o acceso; (f) dentro de `StrictMode` el resultado es el mismo. Verificación: falla porque `AuthGate` no existe.
- [x] 3.4 Implementar `AuthGate`, el contexto con los clientes y `src/app/messages.ts`. Verificación: 3.3 en verde; `pnpm eslint .` sin errores de `react-hooks`.

## 4. `LoginPage` (criterios 2 y 3)

- [x] 4.1 Escribir `src/app/session/login-errors.test.ts` (sin DOM): textos de la decisión 4 para `401`; `429` con 900, 601, 60, 59, 1, 0 y sin tiempo; `400`, `500` y `NetworkError`; ninguno contiene el `message` de la API. Y validación: campos vacíos, usuario de 61 caracteres, usuario con carácter de control, contraseña de 257 caracteres. Verificación: falla porque el módulo no existe.
- [x] 4.2 Implementar `login-errors.ts`, con la validación basada en `LoginRequestSchema`. Verificación: 4.1 en verde.
- [x] 4.3 Escribir `src/app/session/LoginPage.test.tsx` con MSW: (a) contraseña incorrecta y usuario inexistente → el mismo texto en `role="alert"`, sin pestañas ni aviso de caducidad; (b) tras el `401`, usuario conservado, contraseña vacía y con foco; (c) ningún enlace, un solo formulario, un solo botón y ningún texto de registro, recuperación o proveedor; (d) solo teclado: foco inicial en Usuario, Tab, contraseña, Intro → se envía; (e) etiquetas asociadas, `type="password"` y `autocomplete` correctos; (f) campo vacío → error asociado con `aria-describedby` y `aria-invalid`, foco en el primero erróneo y ninguna petición; (g) `429` con `Retry-After: 900` → "15 minutos", y otro usuario se puede enviar; (h) `500` y fallo de red → mensaje propio y campos conservados; (i) doble envío → una sola petición. Verificación: falla porque el componente no existe.
- [x] 4.4 Implementar `LoginPage`. Verificación: 4.3 en verde.

## 5. `AppShell` y pestañas (criterio 1)

- [x] 5.1 Escribir `src/app/shell/AppShell.test.tsx`: (a) la navegación tiene exactamente Diario, Tareas, Objetivos e Informe, en ese orden, y una sola con `aria-current="page"`; (b) `/tasks` abre Tareas, y `/` y `/unknown` llevan a `/diary`; (c) se cambia de pestaña con ratón y con teclado, y atrás vuelve a la anterior; (d) "Cerrar sesión" está visible en cada una de las cuatro. Verificación: falla porque el componente no existe.
- [x] 5.2 Implementar `tabs.ts`, `AppShell` y las cuatro páginas con solo su título en `src/features/{diary,tasks,objectives,report}/` (borrando sus `.gitkeep`). Verificación: 5.1 en verde.
- [x] 5.3 Añadir `src/app/app.css` (variables, tema según `prefers-color-scheme`, foco visible, navegación que salta de línea) e importarlo en `main.tsx`. Verificación: `pnpm --filter @diario/web build` pasa; a mano, los dos temas se leen y el foco se ve al tabular.

## 6. Integración: entrar, salir y cambiar de usuaria (criterios 1, 4, 5 y 7)

- [x] 6.1 Reescribir `src/app/App.test.tsx` con la aplicación completa, MSW con sesión simulada y clientes nuevos por test: (a) entrar desde `/` y desde `/tasks` lleva a `/diary` con las cuatro pestañas y el foco en el contenido principal; (b) "Cerrar sesión" desde cada pestaña con `204` → acceso sin aviso, y la petición siguiente recibe `401`; (c) con `401` → acceso, sin aviso ni error; (d) con `500` y con fallo de red → misma pestaña, `role="alert"`, datos en caché intactos, y el reintento con `204` sale; doble pulsación → una sola petición; (e) un `401` en cada una de las cuatro pestañas → acceso con el aviso de caducidad; (f) `demo` carga datos y sale, `demo2` entra → la caché no contiene nada de `demo`; (g) la respuesta de una consulta en curso que llega tras salir no se guarda ni se ve. Verificación: falla porque `App` no monta las piezas.
- [x] 6.2 Montar `App` (`QueryClientProvider`, contexto de clientes, `BrowserRouter`, `AuthGate`, `LoginPage`, `AppShell`) y el cierre de sesión con vaciado de caché. Verificación: 6.1 y el resto de tests de `@diario/web` en verde.
- [x] 6.3 Documentar en `CLAUDE.md` el estado del proyecto con E1-1.7 y las reglas para las pestañas siguientes (obtener el cliente del contexto, pasar `signal`, no usar `refetchInterval`, no guardar la sesión en TanStack Query, simular la API con MSW), y ajustar `docs/arquitectura.md` §6.1 (tema por CSS sin `ThemeProvider`; estados de `AuthGate`). Verificación: `pnpm prettier --check .` pasa.

## Correcciones de la revisión adversarial

- [x] R.1 Entrar desde `/tasks` no monta Tareas en ningún momento (`BrowserRouter useTransitions={false}`). Verificación: test en `App.test.tsx`, visto fallar antes.
- [x] R.2 Cada envío del acceso descarta antes de validar el mensaje general anterior, incluido el de sesión caducada. Verificación: tests en `LoginPage.test.tsx`, vistos fallar antes.
- [x] R.3 Los errores de campo se anuncian con `role="alert"`, conservando `aria-describedby` y `aria-invalid`. Verificación: test con el foco ya en la contraseña, visto fallar antes.
- [x] R.4 La respuesta tardía de un cierre de una sesión ya perdida no afecta a la siguiente. Verificación: tests con `204`, `500` y `401` tardíos en `App.test.tsx`, vistos fallar antes.
- [x] R.5 Documentar en `CLAUDE.md`, en las reglas de las historias de las pestañas, que tras una mutación se usa `invalidateQueries` y no `setQueryData` con la respuesta, porque una respuesta que llega después de cerrar sesión dejaría datos de una usuaria en la caché de la siguiente. Verificación: `pnpm prettier --check` y `openspec validate add-login-page-and-app-shell --strict` sin errores.

## 7. Comprobación final

- [x] 7.1 `make validate`, `make test`, `make build`, `make test-integration-ci` y `make image-check` en verde; construir la imagen web y pasar `apps/web/scripts/check-image.sh`. Verificación: salida de los comandos sin errores.
- [x] 7.2 Prueba manual con `docker compose -p verify` (proyecto desechable; las contraseñas del _seed_ las pone la propietaria en su `.env`): entrar solo con teclado, contraseña incorrecta y usuario inexistente, bloqueo tras 3 fallos, recargar en `/tasks`, cerrar sesión desde cada pestaña, y cerrar sesión con `api` detenida. Verificación: comportamiento de los specs anotado en la PR, sin contraseñas; `down -v` al terminar.
- [x] 7.3 `git diff --stat main -- apps/api/src/domain apps/api/src/application apps/api/prisma docs/api/openapi.yaml prompts.md docs/propuesta` vacío, y ninguna contraseña ni secreto en lo añadido. Verificación: salida de los comandos.
- [x] 7.4 Repasar el análisis OWASP contra el código final, ejecutar `pnpm audit --prod` y anotar el resultado en la PR. Verificación: cada categoría aplicable apunta a un test o a una configuración; `openspec validate add-login-page-and-app-shell --strict` sin errores.

Evidencia de la comprobación final (2026-12-27, commit 9ece51c):

- 7.1: `make validate`, `make build`, `make test` (API 205 pruebas, web 133), `make test-integration-ci` (50 pruebas), `make image-check` y `apps/web/scripts/check-image.sh` de la imagen web, en verde.
- 5.3: temas claro y oscuro revisados en capturas de Chromium; foco visible en enlace, botón y campo; contrastes por encima de WCAG AA.
- 7.2: hecha con un proyecto compose desechable (`-p verify`) y contraseñas aleatorias, no con el `.env` de la propietaria, en Chromium. Con `api` detenida, el cierre de sesión tardó unos 60 s en responder (504 de nginx). No probado en la aplicación real: el aviso de sesión caducada y las respuestas tardías (cubiertos solo por tests), el lector de pantalla y otros navegadores.
- 7.3: `git diff --stat main` sobre las rutas indicadas vacío; sin contraseñas ni secretos en lo añadido.
- 7.4: `openspec validate add-login-page-and-app-shell --strict` correcto. `pnpm audit --prod` da 2 vulnerabilidades altas (`deepmerge-ts` y `effect`, vía `prisma`), con las mismas versiones en `main`; seguimiento aparte. Este resultado se copiará a la descripción de la PR, que aún no existe.

## Workflow follow-up

- E5-1.4 sustituye los textos mínimos de carga y error de `AuthGate` por los componentes comunes.
- E5-1.2 añade `@diario/shared/kernel` con el mismo mecanismo de compilación.
- Archivar el change cuando se cumplan los requisitos de revisión del proyecto.
