# Design

## Context

Motivación en `proposal.md`. Estado actual que condiciona el diseño:

- `createApiClient().request` no envía la fecha. El servidor (`ClientDateInterceptor`) la exige en todo método que no sea `GET`, `HEAD` u `OPTIONS`, salvo en `/api/auth`, y la admite a ±1 día de su fecha UTC.
- `CalendarDate` (`@diario/shared/kernel`) no usa `Date` por contrato (spec `calendar-date`) y solo se crea con `fromIso`.
- `AuthGate` desmonta `AppShell` al terminar la sesión, por cierre o por `401`, y muestra `LoginPage` antes de cualquier sesión nueva. Tiene sus propios avisos mínimos, que el diseño de `add-login-page-and-app-shell` dejó para sustituir aquí.
- `app/shell/tabs.ts` importa las páginas de `features/`, así que lo que usen las pestañas no puede vivir en el shell. `src/shared/` está vacío.

Lo marcado como **comprobado** se probó el 2026-12-31 en una copia desechable con las versiones instaladas (Vitest 5.1.2, TanStack Query 5.108.9).

## Goals / Non-Goals

**Goals:** que una pestaña nueva obtenga la fecha, los mensajes y los estados de carga sin repetir reglas, y que hacerlo bien sea el camino más corto.

**Non-Goals:** cola o historial de mensajes; el texto de cada acción (lo pone su historia); traducir en común los códigos de error de la API.

## Decisions

### 1. Fecha local: `shared/local-date.ts`, calculada en cada petición

`localToday(): CalendarDate` toma `new Date()`, lee `getFullYear`, `getMonth` y `getDate`, rellena con ceros y pasa el texto a `CalendarDate.fromIso`. Nunca `toISOString`, que daría la fecha UTC.

- Vive en la web y no en `kernel`, que no puede consultar el reloj. En `shared/` y no en `api/`, porque el selector de fecha del Diario (E2-1) necesita el mismo "hoy".
- `request` la llama en cada escritura, no al crear el cliente: la pestaña puede quedar abierta pasada la medianoche.
- Es escritura todo método que, en mayúsculas, no sea `GET`, `HEAD` u `OPTIONS`: la misma regla que el servidor, así que un método nuevo queda cubierto.
- `/auth` se excluye por segmento (`/auth` seguido de `/`, `?`, `#` o el final): `/authors` no es autenticación.

Alternativa descartada: un reloj inyectable en el cliente. `Date` simulado basta y no añade una dependencia que solo usarían los tests.

**Zona en los tests:** `vi.stubEnv("TZ", zona)` más `vi.useFakeTimers({ toFake: ["Date"], now })`, deshechos en `afterEach`. **Comprobado:** cambia de verdad la zona de `Date` con el pool `forks` y no con `threads`. `forks` es el valor por defecto; se fija en `vite.config.ts` con un comentario, para que un cambio de pool no rompa los tests sin explicación. Los dos casos, Auckland y Los Ángeles, caen a lados distintos de la medianoche UTC, de modo que usar la fecha UTC falla en ambos.

### 2. `ToastHost`: un componente que da el contexto y pinta el mensaje

En `shared/feedback/`: `ToastHost` (envuelve a sus hijos, guarda el mensaje y lo pinta) y `useToast()`, que devuelve `{ showSuccess(text), showError(text) }` con identidad estable y lanza un error si falta el host, como `useApiClient`. Las funciones solo aceptan texto, nunca un `Error`, para que no se cuele el `message` de la API.

- **Montaje:** dentro de `AppShell`, con la zona de mensajes entre la cabecera y `main`. Con CSS se ve fija abajo; en el DOM queda antes del contenido, para que el tabulador siga hacia él.
- **Sesión:** el estado vive en el host, que se desmonta al terminar la sesión. Una mutación tardía conserva las funciones del host desmontado, cuyo cambio de estado React ignora; no puede alcanzar el de la sesión siguiente. Por eso no hay almacén global ni suscripción a `onSessionLost`.
- **Un solo mensaje, el último.** Con una lista, el flujo más común (falla, se corrige, se guarda) dejaría a la vez "No se pudo guardar" y el éxito.
- **Duración:** el éxito dura 5 segundos; el error se queda, porque puede contener lo que hay que corregir. El temporizador es un efecto ligado al `id` del mensaje, con limpieza: sustituir, cerrar o desmontar lo cancela.
- **Accesibilidad:** dos regiones siempre presentes, `role="status"` y `role="alert"`, vacías sin mensaje. El texto se inserta con `key` igual al `id`, de modo que un texto repetido es un nodo nuevo y se vuelve a anunciar. "Cerrar" queda fuera de las regiones, para que no se lea como parte del mensaje. Si el foco está en "Cerrar" cuando el mensaje desaparece, pasa al contenedor (`tabIndex={-1}`) en lugar de perderse.
- **Consecuencia:** con sesión hay siempre una región `alert`, así que dos comprobaciones de `App.test.tsx` que buscan "la única alerta" o "ninguna alerta" dentro del marco se ajustan para mirar el texto. El aviso de cierre de sesión fallido sigue donde está.

`shared/messages.ts` reúne los textos comunes y la ayuda `saveFailedMessage(reason?)`: "No se pudo guardar." o "No se pudo guardar: <motivo>". Incluye el motivo de `CLIENT_DATE_INVALID` (la fecha del dispositivo no es correcta), que el diseño de E5-1.2 asignó a este ticket y es igual en todas las escrituras.

**Uso en las historias:** el mensaje se publica en `onSuccess`/`onError` de las opciones de `useMutation`. Los que se pasan a `mutate()` no se ejecutan si el componente ya se desmontó, por ejemplo al cambiar de pestaña.

### 3. `QueryView` elige el estado

En `shared/states/`: `LoadingState`, `LoadError`, `EmptyState` y `QueryView`, que recibe la consulta, `isEmpty(data)`, el texto del vacío y una función que pinta los datos.

| Consulta                    | Se muestra                              |
| --------------------------- | --------------------------------------- |
| Sin datos, sin error        | `LoadingState`                          |
| Sin datos, con error        | `LoadError`                             |
| Con datos, sin error        | Los datos, o `EmptyState` si está vacía |
| Provisionales vacíos        | `LoadingState`                          |
| Con datos no vacíos y error | `LoadError` y debajo los datos          |
| Con datos vacíos y error    | `LoadError`                             |

- **Por construcción:** `shared/states/index.ts` no exporta `EmptyState`; la única forma de mostrarlo es `QueryView`, que exige datos y ausencia de error. `LoadingState` y `LoadError` sí se exportan, porque los usa `AuthGate`.
- **Recarga fallida:** se conservan los datos, pero con aviso, para no presentar como actual algo que no lo es. El error y los datos ocupan posiciones fijas del árbol, así que la aparición del aviso no vuelve a montar los datos ni borra lo escrito.
- **Reintento:** `refetch({ cancelRefetch: false })`, para que dos pulsaciones no dupliquen la petición. Sin datos, TanStack vuelve a `pending` y se ve la carga; con datos, el error sigue hasta que la recarga termina bien (**comprobado**).
- **Datos provisionales:** con `placeholderData` (por ejemplo `keepPreviousData` o `[]`) la petición real sigue pendiente; si están vacíos y no hay error, se muestra la carga y no el vacío.
- **Reintento fallido:** mientras `isFetching`, el botón lleva `aria-disabled` (no `disabled`, para no perder el foco). El párrafo de la alerta lleva `key` igual a `errorUpdateCount`, así que un nuevo fallo lo inserta de nuevo y se vuelve a anunciar, sin volver a montar el botón ni los datos.
- **`401`:** no se trata aquí. El cliente avisa y `AuthGate` desmonta el marco.

Alternativas descartadas: dejar la condición a cada pestaña, que es el error que RF-6 quiere evitar; Suspense con `ErrorBoundary`, que oculta los datos cuando no toca y complica el reintento.

### 4. Opciones de TanStack Query: fallar enseguida

`app/query-client.ts` exporta `createQueryClient()`, que usa `api-client.ts` y los tests, con `retry: false` en consultas y `networkMode: "always"` en consultas y mutaciones.

- Por defecto hay tres reintentos con esperas de 1, 2 y 4 segundos: unos 7 segundos de "Cargando…" con el almacenamiento detenido. "Reintentar" es explícito, igual que en `AuthGate`.
- Por defecto, sin conexión, consultas y mutaciones quedan en pausa: la carga no termina nunca y el guardado no da ningún mensaje. Con `always` fallan al momento (**comprobado**).

Con `networkMode: "always"`, TanStack desactiva por defecto la recarga al recuperar la red, así que las consultas fijan `refetchOnReconnect: true`: un error por falta de conexión se resuelve solo al volver.

No se cambia la recarga al volver a la ventana, que responde a una acción de la usuaria. Sigue prohibido `refetchInterval`.

La recarga al recuperar la red, como la de volver a la ventana, renueva la caducidad de 30 minutos de la sesión. Se acepta porque ocurre una vez por reconexión y no es un sondeo periódico.

### 5. `AuthGate` reutiliza `LoadingState` y `LoadError`

Con `messages.unavailable` como texto del error. Mismos roles, textos y botón; solo cambia que el error toma el color de `.error`. `AuthGate.test.tsx` no se toca: es la prueba de que nada cambia. No usa `QueryView`, porque la sesión no está en TanStack Query. "Cargando…" y "Reintentar" pasan de `app/messages.ts` a `shared/messages.ts`.

### 6. Dependencias entre carpetas

`shared/` solo importa paquetes y su propio código; nunca `app/`, `features/` ni `api/`. `api/` puede importar `shared/local-date`; `features/` y `app/` importan `shared/`. No se añade una regla de ESLint: la comprobación es un `grep` en `tasks.md`.

### 7. OWASP Top 10

| Categoría             | Aplicación                                                                                                           |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A01 Control de acceso | Un mensaje puede contener datos de la usuaria: no sobrevive a su sesión (decisión 2)                                 |
| A03 Inyección         | Los textos se pintan como texto de React, nunca como HTML                                                            |
| A04 Diseño inseguro   | La fecha del cliente no es de confianza: el servidor sigue validando el margen. El error nunca se confunde con vacío |
| A05 Configuración     | Ruta relativa y mismo origen: la cabecera no abre CORS                                                               |
| A06 Componentes       | Sin dependencias nuevas                                                                                              |
| A07 Autenticación     | El `401` sigue en un solo sitio; no hay sondeo que renueve la caducidad                                              |
| A09 Registro          | Ni la fecha ni los errores se escriben en la consola; el `message` de la API no se muestra                           |
| A02, A08, A10         | Sin cambios: no hay datos cifrados, artefactos ni peticiones a destinos externos                                     |

## Risks / Trade-offs

- [Dos acciones casi simultáneas: el éxito de la segunda tapa el error de la primera] → caso raro con una sola usuaria; cada formulario conserva lo escrito si falla.
- [Un fallo puntual de red se ve como error, sin reintento] → "Reintentar" está al lado y los datos ya cargados se conservan.
- [Con el reloj del dispositivo mal puesto fallan todas las escrituras] → decisión D-3; el motivo se explica en el mensaje.
- [`QueryView` con una consulta desactivada (`enabled: false`) o cancelada y sin datos muestra "Cargando…" sin petición en curso] → quien la use no debe montarla hasta que la consulta esté activa.
- [Un mensaje de error fijo abajo puede tapar contenido] → se puede cerrar; la comprobación a 360 px es de E1-2.
- [Una escritura de una sesión anterior puede recibir un `401` tardío y cerrar la nueva] → ya ocurre hoy en el cliente y no lo cambia este change.
