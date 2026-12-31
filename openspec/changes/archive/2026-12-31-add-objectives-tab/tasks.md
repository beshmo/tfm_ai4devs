# Tasks

Criterios heredados de [E5-1](../../../../docs/backlog/E5-objetivos/us-crear-y-editar-objetivos.md) y DoD de E5-1.5:

| Criterio o DoD                                               | Tareas             |
| ------------------------------------------------------------ | ------------------ |
| 1 · Alta con mensaje de éxito y tarjeta                      | 4.1, 4.2           |
| 2 · Sin título se rechaza con un error y no se crea nada     | 3.1, 4.1, 4.2      |
| 4 · Edición de los tres campos, también si solo había título | 4.3, 4.4           |
| 5 · Tarjeta con los textos y los contadores (3, 1 y 2)       | 2.3, 2.4           |
| 7 · Estado vacío con el "Detalle por objetivo"               | 2.3, 2.4           |
| 8 · Carga y error de carga, nunca el vacío                   | 2.3, 2.4           |
| DoD · Formulario usable solo con teclado                     | 4.1, 4.3, 5.3      |
| DoD · Textos en español                                      | 2.3, 3.1, 4.1      |
| DoD · #52: la lista se recarga también tras un `500`         | 4.3, 4.4           |
| DoD · El foco no se pierde cuando "Reintentar" desaparece    | 1.1, 1.2, 1.3, 5.3 |
| DoD · Se ve dónde queda el foco tras cerrar un mensaje       | 1.4, 1.5, 5.3      |

Los tests se escriben antes y se ven fallar por el motivo esperado. La API se simula con MSW y el cliente de consultas sale de `createQueryClient()`, salvo en `shared/`. Se ejecutan con `pnpm --filter @diario/web test`.

## 1. Foco en las piezas comunes (TDD)

- [x] 1.1 Escribir los tests del foco de "Reintentar" (diseño, decisión 8):
  - `src/shared/focus/use-focus-fallback.test.tsx`: al desmontarse un elemento con el foco dentro, este pasa al destino, también en `StrictMode`; con el foco en otro sitio no se mueve.
  - `QueryView.test.tsx`: la zona es un `group` con el nombre de `label`; tras fallar la primera carga, "Reintentar" con el teclado deja el foco en la zona, que sigue siendo el mismo nodo con el foco cuando llegan los datos o el vacío, y Tab llega al primer control de los datos; tras una recarga fallida, el foco pasa a la zona cuando el reintento termina bien; con el foco en un campo, no se mueve. Los tests existentes solo cambian para pasar `label`.
  - `AuthGate.test.tsx`: "Reintentar" con el teclado deja el foco en `main` mientras se comprueba, y sigue ahí si vuelve a fallar; con sesión, `renderApp` recibe `focusContent` verdadero tras un reintento y falso sin él.
  - `App.test.tsx`: tras un reintento, el foco está en el contenido principal con sesión y en "Usuario" sin ella.

  Verificación: fallan porque el foco acaba en `body` o falta el módulo.

- [x] 1.2 Implementar `useFocusFallback` y usarlo en `LoadError` (`focusFallbackRef`) y `QueryView` (zona con `label`). Verificación: tests de `use-focus-fallback` y `QueryView` en verde.
- [x] 1.3 Usarlo en `AuthGate`, con un solo `main` para la comprobación y el error, y cambiar `fromLogin` por `focusContent` en `renderApp` y en `App`. Verificación: tests de 1.1 en verde y los demás de `AuthGate` y `App` sin cambios.
- [x] 1.4 Cambiar en `ToastHost.test.tsx` los tests del foco: al cerrar con el teclado y con el ratón, y al caducar un éxito, vuelve al control del que venía; si ese control ha desaparecido o no lo había, pasa al contenido; la zona ya no puede recibir el foco. En `AppShell.test.tsx` o `App.feedback.test.tsx`, que el destino es `main`. Verificación: fallan porque el foco va a la zona.
- [x] 1.5 Implementarlo en `ToastHost` (`contentRef`) y pasarle `mainRef` desde `AppShell`. Verificación: tests de 1.4 en verde y los demás de `ToastHost` sin cambios.

## 2. Consulta, tarjetas y estados (TDD)

- [x] 2.1 Escribir `src/api/objectives.test.ts`: la consulta pide `/api/objectives` con `signal`, devuelve los `items` y rechaza un `200` que no cumple el contrato; `createObjective` y `updateObjective` envían método, ruta y cuerpo, y aceptan una respuesta fuera de contrato; `reloadObjectives` con la primera carga en curso envía una segunda petición y la respuesta tardía de la primera no llega a la caché. Verificación: fallan porque falta el módulo.
- [x] 2.2 Implementar `src/api/objectives.ts` y exportarlo en `api/index.ts` (diseño, decisión 1). Verificación: tests de 2.1 en verde; al quitar `cancelQueries` falla el último (restaurarlo después).
- [x] 2.3 Escribir `src/features/objectives/ObjectivesPage.test.tsx`, parte de lectura:
  - Criterio 5: tarjeta con título (`h3`), descripción, "Cómo se mide" y "3 tareas · 1 completada · 2 logros", en el orden de la API; "1 tarea · 0 completadas · 1 logro"; solo título, sin la etiqueta "Cómo se mide"; HTML pintado como texto; archivado con su marca.
  - Criterio 7: sin objetivos, el texto con "Detalle por objetivo"; con solo archivados, no se ve.
  - Criterio 8: respuesta retrasada, "Cargando…" sin vacío; `500`, fallo de red y respuesta fuera de contrato, error con "Reintentar" sin vacío. "+ Nuevo objetivo" está en los cuatro estados.

  Verificación: fallan porque la pestaña solo tiene su título.

- [x] 2.4 Implementar `ObjectivesPage`, `ObjectiveList`, `ObjectiveCard` y sus textos en `features/objectives/messages.ts`, con los estilos en `app.css` (diseño, decisiones 6 y 7; `textarea` como `input`). Adaptar los tests del marco: `AppShell.test.tsx` sustituye la página por un componente de prueba y `App.test.tsx` responde a `GET /api/objectives` y mira solo la entrada de tareas de la caché donde haya sesión. Verificación: suite web en verde, sin peticiones sin simular.

## 3. Reglas del formulario (TDD)

- [x] 3.1 Escribir `src/features/objectives/objective-form.test.ts`, sin DOM:
  - Validación: título vacío y en blanco; 200 y 201 caracteres, también con emojis; 2000 y 2001 en los otros dos; NUL y sustituto suelto; un solo error por campo; devuelve los textos recortados, con `null` para los vacíos.
  - Cambios: solo los campos distintos; vaciado como `null`; espacios en los extremos no son un cambio; sin cambios, nada; los campos de un intento fallido se incluyen siempre; un título con salto de línea sin tocar no se envía.
  - Errores: `CLIENT_DATE_INVALID`, `404`, `VALIDATION_FAILED` con campos conocidos, desconocidos, sin `details` o con otra forma, `500` y red; ningún texto contiene el `message` de la API.

  Verificación: fallan porque falta el módulo.

- [x] 3.2 Implementar `objective-form.ts` con `CreateObjectiveRequestSchema` (diseño, decisiones 3 y 5). Verificación: tests de 3.1 en verde.

## 4. Alta y edición (TDD)

- [x] 4.1 Ampliar `ObjectivesPage.test.tsx` con el alta:
  - Criterio 1: los tres campos, mensaje de éxito, formulario cerrado y tarjeta; también desde el vacío, con error de carga y con la primera carga pendiente.
  - Criterio 2: sin título, error asociado al campo (`aria-invalid`, `aria-describedby`, `alert`), foco en él y ninguna petición.
  - Solo con teclado: abrir, escribir, recorrer con Tab y guardar; Intro en el título envía y en la descripción añade una línea; foco en el título al abrir y en "+ Nuevo objetivo" al guardar y al cancelar; Escape no cierra.
  - Fallos: `500`, red, `CLIENT_DATE_INVALID` y campo rechazado por el servidor muestran su texto, sin el `message` de la API, y conservan lo escrito; repetir con éxito funciona.
  - Dos envíos seguidos, una petición; mientras guarda, "Guardando…", campos de solo lectura y "Cancelar" sin efecto.

  Verificación: fallan porque no hay formulario.

- [x] 4.2 Implementar `ObjectiveForm`, `useInlineForm` y el alta (diseño, decisiones 2, 3 y 4). Verificación: tests de 4.1 en verde.
- [x] 4.3 Ampliar los tests con la edición:
  - Criterio 4: completar un objetivo que solo tenía título; cambiar uno envía solo ese campo; vaciar uno envía `null`; sin cambios no hay petición.
  - **#52:** tras un `500` la lista se vuelve a pedir y, al cancelar, la tarjeta muestra el valor guardado; volver al valor original y guardar lo envía.
  - Recarga retrasada: mensaje visible, formulario guardando y sin la tarjeta anterior; recarga fallida tras un éxito: formulario cerrado, éxito y error de carga.
  - Lo escrito se conserva si la lista se recarga con otros datos o falla, y en un segundo formulario abierto cuando se guarda el primero.
  - Foco en "Editar" de su tarjeta al guardar y al cancelar; no se mueve si estaba en otro formulario; tras un `404` desaparece la tarjeta y el foco queda en el `h2`, también si era la única.

  Verificación: fallan porque no hay edición.

- [x] 4.4 Implementar la edición en `ObjectiveCard` (diseño, decisiones 2, 4, 5 y 8). Verificación: tests de 4.3 en verde; al cambiar `onSettled` por `onSuccess` falla el de #52 (restaurarlo después).
- [x] 4.5 Escribir `src/app/App.objectives.test.tsx`: con un guardado pendiente, el mensaje sale en otra pestaña y al volver se pide la lista; con la respuesta tardía de un alta de `demo` y la sesión de `demo2` iniciada, no hay mensaje, la caché no contiene nada de `demo` y se ven solo los objetivos de `demo2`. Son tests de integración de lo ya construido: comprobar que detectan el fallo poniendo un momento `setQueryData` con la respuesta. Verificación: en verde.

## 5. Documentación y comprobación final

- [x] 5.1 Revisar el diseño, decisiones 1 y 9: `grep -rnE 'from "(\.\./)+(app|features|api)' apps/web/src/shared`, `grep -rnE 'from "(\.\./)+(app|features)' apps/web/src/api` y `grep -rnE "dangerouslySetInnerHTML|console\.|refetchInterval|setQueryData" apps/web/src --include=*.ts --include=*.tsx --exclude=*.test.*` no devuelven nada, ninguna feature importa de otra, y `git diff main -- apps/web/package.json pnpm-lock.yaml` está vacío.
- [x] 5.2 Actualizar `CLAUDE.md`: el estado del proyecto y las reglas de `apps/web` (consultas compartidas en `api/`; recargar en `onSettled`, cancelando antes la carga en curso; `label` en `QueryView`; `useFocusFallback` para lo que desaparece con el foco). Actualizar `docs/arquitectura.md` §6.1 (filas de `ToastHost`, `QueryView` y `ObjectiveList`, con `ObjectiveForm`) y §6.2 (dónde viven las consultas y cuándo se recargan). Verificación: `make format-check` pasa.
- [x] 5.3 Comprobar la pestaña en un navegador real, sin añadir nada al repositorio: levantar un proyecto de compose desechable (`-p verify`, con `WEB_PORT` y `POSTGRES_PORT` libres y un fichero de entorno temporal con contraseñas aleatorias) y recorrerlo con la imagen de Playwright de Microsoft en un contenedor. Comprobar, solo con teclado: alta y edición; el contorno de foco visible tras "Cerrar" y tras "Reintentar" (con `api` parado y arrancado de nuevo, también al abrir la aplicación); los saltos de línea; y un texto de 200 caracteres sin espacios a 360 px sin desplazamiento horizontal. Eliminar después el proyecto con `down -v`. Si no se puede descargar la imagen, dejar la tarea sin marcar y decirlo, para hacerla a mano.
- [x] 5.4 Ejecutar `make validate`, `make build`, `make test` y `openspec validate add-objectives-tab --strict`. Verificación: todo en verde.

## 6. Correcciones de la verificación y la revisión adversarial

- [x] 6.1 Con TDD: el texto del fallo dentro del formulario, el error de campo anunciado de nuevo y el control con el foco por encima del mensaje (diseño, decisiones 2, 3 y 9). Comprobado en un navegador real a 1000x1000 y 360x740.
- [x] 6.2 Añadir los tests que faltaban (texto pegado sobre el límite, foco ante un campo rechazado, fallo en otra pestaña, doble envío, destino del foco que es un ancestro, `relatedTarget` nulo y aserción de caché completa en `App.test.tsx`). Cada uno de los nuevos falla con su mutación.
- [x] 6.3 Anotar en el diseño los riesgos aceptados y actualizar las especificaciones.
- [x] 6.4 Quitar de `CLAUDE.md` la segunda descripción, repetida, de E5-1.4 y "; the tabs still have no content" de la primera.
- [x] 6.5 Ejecutar `make validate`, `make build`, `make test` y `openspec validate add-objectives-tab --strict`.
