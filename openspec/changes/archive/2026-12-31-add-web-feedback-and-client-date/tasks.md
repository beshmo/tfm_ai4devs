# Tasks

Criterios heredados de [E5-1](../../../../docs/backlog/E5-objetivos/us-crear-y-editar-objetivos.md) y DoD de E5-1.4:

| Criterio o DoD                                                | Tareas             |
| ------------------------------------------------------------- | ------------------ |
| 8 · Respuesta retrasada: carga y no estado vacío              | 3.1, 3.2           |
| 8 · Almacenamiento detenido: error de carga                   | 3.1, 3.2, 3.3, 3.4 |
| 1 · Guardar muestra un mensaje de éxito (solo el mensaje)     | 2.1, 2.3           |
| 2 · Guardar sin título muestra un error (solo el mensaje)     | 2.1, 2.3           |
| DoD · Fecha local en la cabecera con una zona distinta de UTC | 1.1, 1.2           |
| DoD · Un estado de carga nunca muestra el vacío               | 3.1, 3.2           |
| E1-2 · Prefijo "No se pudo guardar" y textos en español       | 2.1, 2.3           |

Los tests se escriben antes y se ven fallar por el motivo esperado. Las pestañas siguen sin contenido: se usan componentes de prueba definidos en los propios tests. Se ejecutan con `pnpm --filter @diario/web test`.

## 1. Fecha local en las escrituras (TDD)

- [x] 1.1 Escribir los tests, con `vi.stubEnv("TZ", …)` y solo `Date` simulado, deshechos en `afterEach` (diseño, decisión 1):
  - `src/shared/local-date.test.ts`: `Pacific/Auckland` a las `2026-11-23T12:00:00Z` → `2026-11-24`; `America/Los_Angeles` a las `2026-11-23T03:00:00Z` → `2026-11-22`; mes y día de una cifra con cero delante; devuelve un `CalendarDate`.
  - `src/api/client.test.ts`: las dos zonas anteriores en la cabecera; `POST`, `PUT`, `PATCH`, `DELETE` y `post` la llevan, también sin cuerpo; `GET` (también por defecto), `get`, `HEAD` y `OPTIONS` no; `/auth/login` y `/auth/logout` no, y `/authors` sí; el mismo cliente antes y después de la medianoche local del 31 de diciembre envía dos fechas distintas.

  Verificación: fallan porque no existen `localToday` ni la cabecera.

- [x] 1.2 Implementar `src/shared/local-date.ts`, usarlo en `request` y fijar `pool: "forks"` en `vite.config.ts` con un comentario que explique por qué. Eliminar `src/shared/.gitkeep`. Verificación: tests en verde también con `TZ=UTC` y con `TZ=Pacific/Auckland` al lanzar el comando; al cambiar temporalmente `localToday` por `toISOString().slice(0, 10)` fallan las dos zonas (restaurarlo después).

## 2. Mensajes de acción (TDD)

- [x] 2.1 Escribir `src/shared/messages.test.ts` (`saveFailedMessage` con y sin motivo empieza por "No se pudo guardar") y `src/shared/feedback/ToastHost.test.tsx`:
  - Las dos regiones existen vacías antes de cualquier mensaje; el éxito aparece en `status`, el error en `alert`, y el foco no se mueve.
  - El éxito desaparece a los 5 s y el error sigue al minuto; un segundo éxito a los 4 s dura sus 5 s; un error que sustituye a un éxito no se borra con el temporizador de este.
  - Un mensaje nuevo sustituye al anterior, también de otro tipo; el mismo texto repetido es un nodo nuevo.
  - "Cerrar" funciona con el ratón y con el teclado, no está dentro de ninguna región y deja el foco en la zona de mensajes; no hay "Cerrar" sin mensaje.
  - Al desmontar no quedan temporizadores (`vi.getTimerCount()`); una función guardada de un host desmontado no publica en otro; `useToast` sin host lanza un error.

  Verificación: fallan porque faltan los módulos.

- [x] 2.2 Implementar `src/shared/messages.ts` y `src/shared/feedback/` (`ToastHost`, `useToast` e `index.ts`), con sus estilos en `app.css` a partir de las variables existentes (diseño, decisión 2). Verificación: tests de 2.1 en verde.
- [x] 2.3 Escribir `src/app/App.feedback.test.tsx`, con la API simulada con MSW y dos páginas sustituidas por componentes de prueba (como ya hace `App.test.tsx`), una con un botón que guarda con `useMutation`:
  - Un guardado correcto muestra su éxito. Un `400` cuyo `message` está en inglés muestra un error que empieza por "No se pudo guardar", sin ese `message`. Repetirlo con éxito deja solo el éxito.
  - Al cambiar de pestaña con el guardado pendiente, el mensaje aparece en la otra; uno ya visible se conserva.
  - Con un mensaje visible, tras cerrar sesión y tras un `401` no se ve ni en el acceso ni en la sesión siguiente.
  - Un guardado pendiente al terminar la sesión, por las dos vías, que responde con la sesión siguiente iniciada no muestra nada.

  Verificación: fallan porque `AppShell` no monta el host.

- [x] 2.4 Montar `ToastHost` en `AppShell`, entre la cabecera y `main`. Ajustar en `App.test.tsx` solo las comprobaciones de alerta dentro del marco (cierre fallido y respuesta tardía del cierre) para que miren el texto. Verificación: toda la suite web en verde, con `AppShell.test.tsx` sin cambios.

## 3. Carga, error y vacío (TDD)

- [x] 3.1 Escribir `src/shared/states/QueryView.test.tsx`, con `useQuery` real:
  - Respuesta retrasada: "Cargando…" y, en ningún render previo a la respuesta, ni el vacío ni los datos (registrar los renders, no solo el final).
  - Primera carga con error: `alert` con el error de carga y "Reintentar", sin vacío ni datos; al reintentar, "Cargando…" y después los datos o el vacío.
  - Respuesta con elementos: solo los datos. Respuesta sin elementos: solo el vacío.
  - Recarga fallida con datos: error y datos, y un campo a medio escribir conserva su texto; con datos vacíos: solo el error. Al recuperarse desaparece el error.
  - "Reintentar" funciona con el teclado, y dos pulsaciones seguidas envían una petición.

  Verificación: fallan porque falta el módulo.

- [x] 3.2 Implementar `src/shared/states/` (`LoadingState`, `LoadError`, `EmptyState`, `QueryView`) sin exportar `EmptyState` en `index.ts` (diseño, decisión 3). Verificación: tests de 3.1 en verde.
- [x] 3.3 Escribir `src/app/query-client.test.tsx`: con `createQueryClient()`, una consulta que recibe `500` muestra el error tras una sola petición; con `onlineManager.setOnline(false)` (restaurado en `afterEach`) una consulta muestra el error y una mutación ejecuta `onError`, sin quedar en pausa. Verificación: falla porque falta el módulo.
- [x] 3.4 Implementar `src/app/query-client.ts` y usarlo en `api-client.ts` (diseño, decisión 4). Usarlo también en los `renderApp` de `App.test.tsx` y `App.feedback.test.tsx`. Verificación: suite web en verde.
- [x] 3.5 Sustituir en `AuthGate` los avisos propios por `LoadingState` y `LoadError`, y quitar de `app/messages.ts` los textos que pasan a `shared/messages.ts`. Verificación: `AuthGate.test.tsx` en verde sin modificarlo.

## 4. Documentación y comprobación final

- [x] 4.1 Revisar el diseño, decisiones 6 y 7: `grep -rnE 'from "(\.\./)+(app|features|api)' apps/web/src/shared`, `grep -rn "dangerouslySetInnerHTML\|console\.\|refetchInterval" apps/web/src` no devuelven nada, y `git diff main -- apps/web/package.json pnpm-lock.yaml` está vacío.
- [x] 4.2 Actualizar `CLAUDE.md`: el estado del proyecto y las reglas de `apps/web` (mostrar las consultas con `QueryView`; publicar los mensajes con `useToast` en las opciones de `useMutation`, no en `mutate()`; `saveFailedMessage` y nunca el `message` de la API; `localToday()` para "hoy"; la cabecera ya la pone el cliente; `createQueryClient()` en los tests; `TZ` en los tests exige `forks`). Actualizar `docs/arquitectura.md` §6.1 (`QueryView` y filas de `ToastHost` y de estados) y §6.2 (sin reintentos y `networkMode`). Verificación: `make format-check` pasa.
- [x] 4.3 Ejecutar `make validate`, `make build`, `make test` y `openspec validate add-web-feedback-and-client-date --strict`. Verificación: todo en verde.

## 5. Correcciones de la revisión adversarial

- [x] 5.1 Test en `query-client.test.tsx` (una carga fallida sin conexión se repite al volver la red), verlo fallar y añadir `refetchOnReconnect: true`.
- [x] 5.2 Tests en `QueryView.test.tsx` con `keepPreviousData` y `placeholderData: []`, verlos fallar y mostrar `LoadingState` con datos provisionales vacíos y sin error.
- [x] 5.3 Tests en `QueryView.test.tsx` (`aria-disabled` durante la recarga, alerta nueva tras el segundo fallo, foco y texto escrito conservados), verlos fallar y ajustar `LoadError` y `QueryView`. `AuthGate.test.tsx` sin cambios.
- [x] 5.4 En `app.css`, que un texto largo sin espacios no saque "Cerrar" de la pantalla. Sin test: jsdom no calcula la disposición.
- [x] 5.5 Documentar que `QueryView` con una consulta desactivada o cancelada muestra la carga (comentario y diseño), y actualizar diseño, spec y `docs/arquitectura.md` §6.2.
