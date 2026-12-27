# Design

## Context

- `apps/web` tiene `createApiClient({ queryClient, fetch? })` con `request` y `onSessionLost`. Ante un `401` (salvo en `/auth/login`) hace `queryClient.clear()` y avisa. `App` solo monta `QueryClientProvider` y un `<main />` vacío.
- La API ya cumple `login`, `logout` y `me`. La cookie `sid` es `HttpOnly`: la SPA no puede leerla ni borrarla. El bloqueo por intentos es por `username`, dura 15 minutos y responde `429` con `Retry-After` en segundos (900 tras el tercer fallo, 1 en un caso de concurrencia).
- Los esquemas zod del login viven en `apps/api/src/interface/auth/auth-contracts.ts`; `CLAUDE.md` y el diseño archivado de `add-session-login-logout` (decisión 7) los mueven a `packages/shared` cuando la web los necesite.
- La API es CommonJS (`module: commonjs`, `moduleResolution: node10`, Jest sin ESM) y hoy no depende de `shared`, que se publica como fuente TypeScript.
- La arquitectura §6.1 fija `App` (`QueryClientProvider`, `Router`), `AuthGate`, `LoginPage` y `AppShell`; §6.2, estado de interfaz local y sin almacén global, y tema con variables CSS.

Las premisas marcadas como **comprobado** se probaron en una copia desechable del repositorio el 2026-12-27, con las versiones del lockfile.

## Goals / Non-Goals

**Goals:**

- Un único dueño del estado de sesión en el cliente, con transiciones puras y probadas sin DOM (ADR-0002).
- Que las historias siguientes solo añadan contenido a una pestaña y consultas con el cliente común.
- Resolver de una vez cómo consume la API `packages/shared`: E5-1.2 lo necesita enseguida para `CalendarDate`.

**Non-Goals:**

- Componentes comunes de carga y mensajes (E5-1.4): aquí hay solo los textos mínimos dentro de `AuthGate`, que después se sustituyen.
- Diseño visual completo. Solo estilos base que no estorben a E1-2.
- Un temporizador de caducidad en el cliente: el criterio 5 habla de "la siguiente operación" y la caducidad la decide el servidor.

## Decisions

### 1. La sesión es un estado propio de `AuthGate`, fuera de la caché de TanStack Query

Un reductor puro (`app/session/session-state.ts`) con cuatro estados:

| Estado          | Se muestra                                      | Se llega desde                                                                          |
| --------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------- |
| `checking`      | Aviso de carga                                  | Arranque; "Reintentar"                                                                  |
| `unavailable`   | Error de conexión y "Reintentar"                | `GET /auth/me` con cualquier fallo que no sea `401`                                     |
| `anonymous`     | `LoginPage`, con o sin aviso de sesión caducada | `401` al arrancar, cierre correcto (sin aviso) o `401` con el marco abierto (con aviso) |
| `authenticated` | `AppShell`                                      | `me` `200` o login correcto                                                             |

`authenticated` lleva además si hay un cierre en curso. Un aviso de sesión perdida solo pone el mensaje de "sesión caducada" si se estaba en `authenticated` sin cierre en curso; en `anonymous` no cambia nada, así que varios `401` simultáneos dan una sola pantalla.

- **Por qué no `useQuery(["me"])`, como sugiere D-7:** el cliente vacía la caché dentro de la propia petición que recibe el `401`. Eso destruye la consulta en vuelo sin avisar a su observador y la pantalla se queda en `pending` para siempre (**comprobado**). El cierre de sesión tampoco usa `useMutation`, porque `clear()` borra también la caché de mutaciones mientras la suya está en curso (visto en el código de la librería, no probado). D-7 sigue valiendo para las colecciones (§6.2: `entries`, `tasks`, `objectives`, `summary`, `report`).
- Alternativas descartadas: excluir `me` del vaciado (complica el cliente y deja un dato de la usuaria en la caché); un almacén global (lo descarta §6.2).
- `AuthGate` se suscribe a `onSessionLost` **antes** de pedir `me`, en el mismo efecto, y se da de baja al desmontar. La petición lleva `AbortSignal`; como el cliente convierte también la cancelación en `NetworkError`, se ignora cualquier resultado con la señal abortada (doble montaje de `StrictMode`).
- Un cierre de sesión pertenece a la sesión desde la que se pidió. Mientras está en curso, se suscribe también a `onSessionLost`: si la sesión se pierde, aborta la petición y se ignora su resultado (`204`, `500` o `401`), que no toca la sesión siguiente ni su caché. Si el `401` es del propio cierre, la pérdida de sesión ya lleva al acceso, sin aviso. No sirve un ref en `AuthGate` (lo rechaza `react-hooks/refs`).
- La comprobación inicial no se reintenta sola: "Reintentar" es explícito.

### 2. Qué significa cada respuesta

| Operación      | `2xx`                            | `401`                                                      | `429`                   | Red, `5xx`, otros                                   |
| -------------- | -------------------------------- | ---------------------------------------------------------- | ----------------------- | --------------------------------------------------- |
| `GET /auth/me` | Marco                            | Pantalla de acceso, sin aviso                              | Como un fallo           | Error de conexión y "Reintentar"                    |
| `POST /login`  | Vaciar caché, ir a Diario        | Credenciales rechazadas; el cliente ya no avisa de pérdida | Mensaje de bloqueo      | "No se ha podido iniciar sesión"; conserva todo     |
| `POST /logout` | Vaciar caché, pantalla de acceso | Igual que un cierre correcto                               | Como un fallo           | Sigue en el marco, con error y opción de reintentar |
| Cualquier otra | —                                | Vaciar caché, pantalla de acceso con aviso                 | La trata quien la llamó | La trata quien la llamó                             |

- `fetchCurrentUser` y `login` validan la respuesta con `UserSchema`: un `200` que no cumple el contrato (por ejemplo, un HTML intermedio) cuenta como fallo, no como sesión.
- **Cierre fallido:** no se vuelve a la pantalla de acceso, porque la cookie `HttpOnly` podría seguir viva y cualquiera entraría recargando; el criterio 4 exige que tras cerrar se reciba `401`. Si el servidor sí cerró y solo se perdió la respuesta, el reintento recibe `401` y termina bien. Alternativa descartada: vaciar y salir igualmente, que da una falsa sensación de cierre.
- La caché se vacía también al entrar, como defensa adicional: cada sesión empieza sin datos.
- **Respuestas tardías:** `clear()` elimina las consultas y una respuesta posterior ya no se guarda. Los hooks de las historias siguientes deben pasar `signal` a `request` para cancelar además la petición; se anota en `CLAUDE.md`.

### 3. `Retry-After` en `ApiError`

`ApiError` gana `retryAfterSeconds?: number`, leído solo si es un entero no negativo (el formato que emite la API; la variante con fecha de HTTP se trata como ausente). Una función pura convierte segundos en texto: menos de 60, "unos segundos"; si no, minutos redondeados hacia arriba; ausente, "unos minutos". Sin cuenta atrás ni botón desactivado: el bloqueo es por usuario, lo aplica el servidor y otro usuario puede entrar.

### 4. Textos

Ninguna historia fija la redacción; se proponen estos, en un único módulo, sin usar nunca el `message` de la API:

| Situación                | Texto                                                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| Título y botón           | "Diario de trabajo" · "Usuario" · "Contraseña" · "Entrar" (en curso, "Entrando…")            |
| Campo vacío              | "Escribe tu usuario." · "Escribe tu contraseña."                                             |
| Campo no válido          | "El usuario no es válido." · "La contraseña no es válida."                                   |
| `401` del login          | "Usuario o contraseña incorrectos."                                                          |
| `429` con minutos        | "Demasiados intentos fallidos. Vuelve a intentarlo dentro de N minutos." (N = 1: "1 minuto") |
| `429` corto              | "Demasiados intentos. Espera unos segundos y vuelve a intentarlo."                           |
| `429` sin tiempo         | "Demasiados intentos fallidos. Espera unos minutos y vuelve a intentarlo."                   |
| Otro fallo del login     | "No se ha podido iniciar sesión. Inténtalo de nuevo."                                        |
| Sesión perdida           | "Tu sesión ha caducado. Inicia sesión de nuevo."                                             |
| Comprobación inicial     | "Cargando…"                                                                                  |
| Fallo de la comprobación | "No se ha podido conectar con el servidor." · "Reintentar"                                   |
| Cierre fallido           | "No se ha podido cerrar la sesión. Inténtalo de nuevo."                                      |

### 5. Pestañas como rutas, con `react-router`

La arquitectura coloca un `Router` en `App`, usa direcciones como `/tasks?open=T-003` y nginx ya sirve `index.html` en ellas. Rutas: `/diary`, `/tasks`, `/objectives`, `/report`; `/` y cualquier otra redirigen a `/diary` (`replace`).

- **Dependencia:** `react-router` 8 en modo declarativo (`BrowserRouter`, `Routes`, `NavLink`), compatible con React 19 y Node 22.22 (**comprobado**). Se justifica porque la arquitectura ya pide enrutado y las historias siguientes necesitan parámetros en la URL, atrás y adelante. Alternativa: un hook propio sobre la History API; ahorra una dependencia, pero habría que mantener a mano enlaces, parámetros y navegación.
- **Navegación (`nav` con enlaces y `aria-current="page"`), no `role="tablist"`:** cada pestaña es una dirección; el patrón ARIA de pestañas exige flechas y paneles, y rompe "abrir en otra pestaña".
- Tras un login correcto se navega siempre a `/diary` (`replace`): lo pide el criterio 1 sin excepciones y la interfaz descarta recordar la última pestaña. Una recarga con sesión conserva la dirección. `BrowserRouter` lleva `useTransitions={false}`: como transición, la navegación se pintaría después del estado de sesión y la pestaña de la dirección anterior llegaría a montarse.
- `AuthGate` envuelve las rutas y `LoginPage` se muestra sin cambiar la dirección: no hay parámetro de "volver a", así que no hay redirección abierta.
- Las cuatro páginas son componentes con solo su título (`h2`) en `features/<nombre>/`. No se añade un falso estado vacío ni "próximamente".

### 6. Los contratos del login pasan ahora a `packages/shared`

La web los necesita ya: valida el formulario con `LoginRequestSchema` (arquitectura §7) y la respuesta con `UserSchema`. Duplicarlos incumpliría D-6 y el DoD común ("coincide con el esquema zod de `packages/shared`").

- **Punto de entrada `@diario/shared/contracts`**, sin índice raíz (§4 y `monorepo-structure`); se borra `src/index.ts`. `auth-contracts.ts` desaparece de la API sin dejar reexportación; su test se queda en `apps/api` importando de `@diario/shared/contracts`, y así prueba también la resolución real.
- **Consumo:** `shared` se compila a CommonJS en `dist/` (`tsc -p tsconfig.build.json`). `exports["./contracts"]` da `require` → `dist/contracts/index.js` (API y Jest) y `default` → `src/contracts/index.ts` (Vite, Vitest y el typecheck de la web, sin compilar antes). `typesVersions` apunta los tipos a `dist` para `node10`, sin tocar el `tsconfig` de la API. Se quita `"type": "module"` y se añade `"files": ["dist"]`.
- **Comprobado** con esa configuración: `nest build`, los 197 tests `unit` y `contract` de la API, y el build y los tests de la web pasan. **Sin** `dist`, el typecheck, los tests y la imagen de la API **fallan**, así que `shared` se compila antes en todas partes:
  - `Makefile`: objetivo `build-shared`, del que dependen `typecheck`, `build`, `test-unit`, `test-contract`, `test-integration`, `test-integration-ci` y `start-dev`; `clean` borra también su `dist`.
  - Script `test` de la raíz (hook `pre-commit`): compila `shared` y después lanza las suites.
  - `apps/api/Dockerfile`: copia también `tsconfig.base.json` y ejecuta el build de `shared` antes que el de la API. **Comprobado:** la imagen se construye, `check-image.sh` pasa, `pnpm deploy` incluye solo `dist/` y `package.json` de `shared`, y el contrato se carga en ejecución. La imagen `web` no necesita cambios.
- **Alternativas:** `prepare` en `shared` (se ejecuta al instalar, queda obsoleto al editar y complica `pnpm deploy`); pasar la API a `module: node16` (funciona, pero cambia toda su compilación y `ts-jest` llena la salida de avisos); empaquetar la API con webpack (cambia su build por un solo fichero); aplazar el traslado y no compartir nada (posible, pero deja la validación del formulario duplicada y pospone el problema a E5-1.2).
- **Límites (§4):** ESLint amplía `no-restricted-imports`: `domain/` y `application/` no importan `zod` ni `@diario/shared/contracts`, e `infrastructure/` no importa `@diario/shared/contracts`. `layer-boundaries.spec.ts` lo prueba.

### 7. Formulario

- Validación propia con `noValidate`: los avisos nativos salen en el idioma del navegador, no necesariamente en español (RNF-10). Sin `maxLength`, que recortaría en silencio una contraseña pegada.
- `autocomplete="username"` y `"current-password"`, `autocapitalize="none"` en el usuario. La contraseña vive solo en el estado del formulario; se borra al recibir un `401` y se desmonta con la pantalla al entrar.
- Errores generales en `role="alert"`; los de campo, también, además de `aria-invalid` y `aria-describedby`: si el foco ya estaba en el campo, moverlo a él no anuncia nada. Cada envío descarta antes de validar el mensaje general anterior, incluido el de sesión caducada. Foco: usuario al aparecer, primer campo erróneo al validar, contraseña tras un `401`, contenido principal del marco al entrar.
- Mientras hay un envío o un cierre en curso el botón usa `aria-disabled` y se ignora la repetición, en vez de `disabled`, que haría perder el foco.

### 8. Organización y pruebas

- `src/app/session/` (`session-state.ts`, `AuthGate.tsx`, `LoginPage.tsx`, `login-errors.ts`), `src/app/shell/` (`AppShell.tsx`, `tabs.ts`), `src/app/messages.ts` y `src/api/auth.ts` (`login`, `logout`, `fetchCurrentUser`).
- `App` recibe `{ queryClient, apiClient }`, con los de la aplicación por defecto, y los ofrece por contexto; cada test crea los suyos, sin estado compartido.
- Los tests de componentes simulan la API con **MSW** (decisión de la propietaria): interceptan HTTP y así se prueba el cliente real. MSW 3 resuelve las rutas relativas y acepta el `AbortSignal` de jsdom, y no necesita permiso de scripts en `pnpm-workspace.yaml` (**comprobado**). Peticiones no previstas hacen fallar el test.
- Estilos: `app.css` con variables, `color-scheme: light dark` y `prefers-color-scheme`, y navegación que salta de línea. No hace falta un `ThemeProvider` de React: el tema es solo CSS (§6.2).

## Risks / Trade-offs

- [Olvidar compilar `shared` al ejecutar `pnpm --filter @diario/api test` a mano, o tener un `dist` antiguo] → los objetivos de `make` y `pnpm test` lo hacen siempre; el fallo sin `dist` nombra el paquete; se documenta en `CLAUDE.md`.
- [El ticket es de frontend y toca build e imagen de la API] → va en un bloque propio y primero, sin cambios de comportamiento, verificado con la suite completa y `make image-check`.
- [La web valida con el `src` de `shared` y la API con su `dist`] → es el mismo código fuente y CI compila siempre antes.
- [Dos pestañas del navegador comparten la cookie: si en una se sale y se entra con otra usuaria, la otra sigue mostrando los datos ya cargados y sus peticiones van con la sesión nueva] → fuera de los criterios y del uso previsto (una sola usuaria); la API mantiene el aislamiento de cada petición. Se acepta.
- [Con las pestañas vacías nada llama a la API, así que la caducidad solo se nota al recargar o al cerrar sesión] → los tests la provocan con una petición real del cliente; las historias siguientes traen las operaciones.
- [Una consulta automática (sondeo o recarga al volver a la ventana) renovaría la inactividad] → este change no añade ninguna; se anota en `CLAUDE.md` que no se use `refetchInterval`.
- [Un `401` atrasado de la sesión anterior podría cerrar la nueva] → `clear()` y `signal` cancelan las consultas en curso al salir; el caso restante solo obliga a entrar otra vez.
- [La política CSP no existe en `nginx.conf`] → anterior a este change; no se añaden scripts en línea ni `dangerouslySetInnerHTML` que la dificulten después.

## Migration Plan

Sin datos ni migraciones. Se despliega con las imágenes habituales; para volver atrás basta con revertir el commit, porque la API no cambia su contrato.
