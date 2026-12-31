# Design

## Context

Motivación en `proposal.md`. Lo que condiciona el diseño:

- `app/shell/tabs.ts` importa las páginas de `features/`; `shared/` no puede importar `app/`, `api/` ni `features/`.
- `QueryView` conserva montados los datos no vacíos cuando falla una recarga, pero los desmonta si la lista queda vacía.
- `PATCH` puede responder `500` con el cambio guardado (#52), rechaza `{}` y solo cambia los campos presentes. El título admite saltos de línea interiores.
- `GET /api/objectives` devuelve también los archivados. Hoy nadie puede archivar desde la aplicación.

Lo marcado como **comprobado** se probó el 2026-12-31 en una copia desechable con las versiones instaladas (React 19.3.1, TanStack Query 5.108.9, jsdom). El comportamiento en un navegador real se comprueba en la tarea 5.3.

## Goals / Non-Goals

**Goals:** que el Diario pueda usar la misma consulta sin depender de la pestaña, y que ningún fallo pierda lo escrito ni el foco.

**Non-Goals:** borradores que sobrevivan al cambio de pestaña; un componente de formulario genérico; actualización optimista.

## Decisions

### 1. La consulta vive en `api/objectives.ts`

| Exporta                             | Hace                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------- |
| `objectivesQuery(client)`           | `queryOptions` con clave `["objectives"]`; pasa `signal` a `request` y devuelve los `items` |
| `createObjective(client, body)`     | `POST /objectives`                                                                          |
| `updateObjective(client, id, body)` | `PATCH /objectives/{id}`                                                                    |
| `reloadObjectives(queryClient)`     | `cancelQueries` y después `invalidateQueries` sobre la clave                                |

- `features/objectives` y, en E2-1.7, `features/diary` importan de `api/`; ninguna feature importa de otra. El cliente llega como argumento, así que `api/` no importa `app/` y no hay ciclo. Las páginas lo toman de `useApiClient()` (`app/api-context.ts`, que solo importa tipos de `api/`).
- La lista **se valida** con `ObjectiveListSchema.parse`, como ya hace `api/auth.ts`: un `200` que no cumple el contrato es un error de carga, no una tarjeta rota. Las respuestas de `POST` y `PATCH` no se usan ni se validan: rechazarlas diría "No se pudo guardar" de algo guardado.
- **Cancelar antes de invalidar.** Si la primera carga sigue en curso, `invalidateQueries` por sí solo no envía otra petición: reutiliza la pendiente, que puede ser anterior al alta. **Comprobado:** sin cancelar sale una petición; cancelando, dos, y la vista no pasa por el estado de error.

Alternativa descartada: la consulta en `features/objectives`, porque obligaría al Diario a importar de otra feature.

### 2. Guardar: mensaje al momento, cierre tras la recarga

`ObjectiveForm` tiene su `useMutation`, con estas opciones:

- `onSuccess`: `showSuccess("Objetivo guardado.")`. `onError`: `showError(...)`. En las opciones de `useMutation`, así que salen aunque se haya cambiado de pestaña.
- `onSettled`: devuelve `reloadObjectives(queryClient)`. Al devolver la promesa, la mutación sigue pendiente hasta que termina la recarga (**comprobado**: guardar, mensaje, recarga, cierre).
- Cerrar el formulario y marcar los campos rechazados van en las opciones de `mutate()`: no se ejecutan si el formulario ya no está montado, que es lo que se quiere.

Así, al cerrarse el formulario la tarjeta ya tiene los datos nuevos. Si la recarga falla, el formulario se cierra igualmente y `QueryView` avisa de que lo visible puede no ser actual. Vale igual para el alta: un `POST` puede haberse guardado aunque se pierda su respuesta, y ver la tarjeta evita repetirlo.

Nunca `setQueryData`. Una respuesta tardía de otra sesión solo provoca una recarga con la sesión actual, y su mensaje va a un `ToastHost` desmontado.

**El fallo también dentro del formulario.** El mensaje emergente es uno solo: el éxito de otro formulario lo sustituye y el que falló quedaría abierto sin explicación. Por eso, tras un guardado fallido, el formulario muestra además el mismo texto, sin `role="alert"` para no anunciarlo dos veces, hasta el siguiente envío. `ToastHost` no cambia.

**Doble envío:** una `ref`, como en `LoginPage`, porque dos envíos pueden ocurrir antes del siguiente render. Mientras guarda, los campos son `readOnly` y los botones `aria-disabled` (no `disabled`, para conservar el foco); "Cancelar" tampoco actúa, porque no podría deshacer el envío.

### 3. Validación con el esquema del contrato

Alta y edición validan los tres campos con `CreateObjectiveRequestSchema`, que ya recorta y cuenta puntos de código. No se pone `maxlength`: cuenta unidades UTF-16 y recortaría en silencio un texto pegado. Los textos salen del `code` del problema, el primero de cada campo; el `message` de zod no se muestra.

| Caso                            | Texto                                                                                                                                                                 |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Título, `too_small`             | "Escribe un título."                                                                                                                                                  |
| `too_big`                       | "El título no puede tener más de 200 caracteres." · "La descripción no puede tener más de 2000 caracteres." · "«Cómo se mide» no puede tener más de 2000 caracteres." |
| `invalid_format`                | "Este texto contiene caracteres que no se pueden guardar."                                                                                                            |
| Campo rechazado por el servidor | "Este texto no es válido."                                                                                                                                            |

Cada error es un `role="alert"` ligado con `aria-describedby`, y el campo lleva `aria-invalid`, como en `LoginPage`. La `key` del error es un contador de intentos, como en `LoadError` y `ToastHost`: repetir el mismo error inserta un nodo nuevo, que se vuelve a anunciar. Los identificadores salen de `useId`, porque puede haber varios formularios. El foco va al primer campo erróneo. Un título vacío no publica además un mensaje emergente: el error del campo ya se ve y se anuncia.

Mensaje emergente de un guardado fallido, siempre con `saveFailedMessage`:

| Error                                                | Motivo                                                 |
| ---------------------------------------------------- | ------------------------------------------------------ |
| `CLIENT_DATE_INVALID`                                | `messages.invalidClientDate`                           |
| `VALIDATION_FAILED` con `details` de un campo propio | "revisa los campos marcados." y el error en cada campo |
| `404` `NOT_FOUND` al editar                          | "este objetivo ya no existe."                          |
| Cualquier otro, incluido el de red                   | Sin motivo                                             |

`details` llega como `unknown`: se lee comprobando su forma y solo se aceptan los tres `path` conocidos. El foco pasa al primer campo marcado solo si seguía dentro del formulario. En un `401` el formulario ya no existe.

### 4. Formularios en línea, independientes

- **Alta:** "+ Nuevo objetivo" y su formulario están encima de `QueryView`, no dentro. Por eso existen en la carga, en el error y en el vacío, y ningún cambio de la lista los desmonta. El formulario sustituye al botón mientras está abierto.
- **Edición:** cada `ObjectiveCard` guarda si se está editando y cambia su contenido por el formulario, dentro del mismo `li` con `key` igual al `id`. Pueden estar abiertos varios: así ninguno descarta lo escrito en otro ni hay que pedir confirmación.
- **Valores:** el formulario copia el objetivo al abrirse y no sigue después a la lista; una recarga no cambia lo escrito.
- **Teclado:** foco en el título al abrir. Intro en el título envía, por ser un formulario con botón de envío; en las áreas de texto es un salto de línea. Escape no hace nada: descartaría hasta 4000 caracteres sin aviso, y "Cancelar" está a un tabulador.
- **Cierre:** `useInlineForm()` (en `features/objectives`, para el alta y la tarjeta) abre, cierra y, si el foco estaba dentro del formulario, lo lleva al botón que lo abrió, que vuelve a montarse en ese momento.

Al cambiar de pestaña se pierde un formulario a medio escribir, como el resto del estado local; el guardado ya enviado continúa.

### 5. `PATCH` con lo que ha cambiado

Se envían los campos cuyo valor recortado (vacío = `null`) difiere de la copia tomada al abrir. Enviar los tres podría pisar un cambio hecho en otra ventana en un campo que la usuaria no ha tocado, y quitaría los saltos de línea de un título que `<input>` no puede mostrar.

Sin cambios no hay petición y el formulario se cierra. Excepción: los campos enviados en un intento fallido se vuelven a enviar siempre, aunque ahora coincidan con la copia, porque aquel intento pudo guardarse (#52).

### 6. Archivados: se muestran, marcados

La lista pinta todo lo que devuelve la API, con la marca "Archivado" en los que lo están. No oculta datos y el vacío es exacto: solo se ve si la API no devuelve ningún objetivo. E5-2 los pasará a su sección, y allí se decidirá qué se ve si todos están archivados.

Alternativa descartada: ocultarlos. Con todos archivados se vería "Todavía no tienes objetivos", que sería falso, o una pestaña en blanco.

### 7. Tarjeta

- `ul role="list"` (sin viñetas, Safari le quita el rol) y un `li` por objetivo, con `h3` para el título; la pestaña ya es `h2`. "Editar" lleva `aria-label` "Editar: <título>" y el formulario se llama "Nuevo objetivo" o "Editar: <título>".
- "Cómo se mide" va en un `dl`, solo si hay texto. La descripción, igual, en un párrafo.
- Contadores en un párrafo: "3 tareas · 1 completada · 2 logros", con singular solo para 1.
- `white-space: pre-wrap` y `overflow-wrap: anywhere` en los tres textos. Se pintan como texto de React.
- Estado vacío: "Todavía no tienes objetivos. Define los que quieras revisar en tu evaluación: agrupan tus tareas en el «Detalle por objetivo» del informe."

### 8. Foco cuando desaparece el control que lo tenía

`shared/focus/use-focus-fallback.ts`: `useFocusFallback(ref, fallbackRef)`. En la limpieza de un `useLayoutEffect`, si el elemento contiene el foco, lo pasa al destino. React ejecuta esa limpieza antes de quitar el nodo del DOM, así que el foco no llega a perderse, y no lo roba si estaba en otro sitio (**comprobado**, también en `StrictMode`).

- **`LoadError`** lo aplica a "Reintentar", con el destino en una propiedad obligatoria, `focusFallbackRef`.
- **`QueryView`** envuelve todo lo que pinta en un `div role="group"` con `tabIndex={-1}` y nombre en una propiedad nueva y obligatoria, `label` ("Lista de objetivos"). Es el mismo nodo en carga, error, vacío y datos, así que el foco sigue ahí. No cambia lo ya especificado: durante la recarga el botón conserva el foco.
- **`AuthGate`** pinta un único `<main tabIndex={-1}>` para la comprobación y para el error, y es el destino. Al terminar, `LoginPage` ya enfoca el usuario; el marco enfoca su contenido, igual que tras un acceso, si hubo algún reintento. Por eso `renderApp` recibe `focusContent` en lugar de `fromLogin`.
- **`ObjectiveCard`** lo aplica a su `li`, con destino en el `h2` de la pestaña: es el caso del `404`, cuando la recarga quita la tarjeta con su formulario.

**`ToastHost`:** la zona deja de recibir el foco. "Cerrar" recuerda de dónde venía (`relatedTarget`, si no es nulo). Al desaparecer el mensaje con el foco en el botón, se enfoca ese control; si el foco no se ha movido, porque ya no existe o no lo había, se enfoca el contenido principal, que `AppShell` pasa en `contentRef` (**comprobado** con teclado, ratón, control desaparecido y sin control previo).

Alternativa descartada: dar altura y nombre a la zona vacía. Dejaría a la usuaria en una caja sin contenido y lejos de lo que hacía.

### 9. El mensaje no tapa el control con el foco

El mensaje está fijo abajo. Mientras hay uno abierto, `app.css` reserva 8rem (hasta cuatro líneas) con `scroll-padding-bottom` en `html` y `padding-bottom` en `body`, ambos con `:has(.toasts-open)`. Así, el `focus()` que devuelve el foco al cerrar un formulario desplaza la página lo necesario, también al final de ella.

Tras un fallo el orden es el contrario: el foco ya está en "Guardar" cuando aparece el mensaje y nada se desplaza. `ObjectiveForm`, al mostrar el texto del fallo, lleva a la vista con `scrollIntoView({ block: "nearest" })` el control con el foco, si sigue dentro del formulario. **Comprobado** en Chromium a 1000x1000 y 360x740: solo con CSS, "Guardar" queda tapado.

Alternativa descartada: hacerlo en `ToastHost` para cualquier control; movería la página con cada mensaje, también mientras la usuaria está en otra cosa.

### 10. OWASP Top 10

| Categoría             | Aplicación                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| A01 Control de acceso | El aislamiento es del servidor. En la web, nada de `setQueryData`: una respuesta tardía no deja datos en la caché de otra sesión         |
| A03 Inyección         | Los textos se pintan como texto, nunca con `dangerouslySetInnerHTML`; el `id` de la ruta viene de una respuesta validada como GUID       |
| A04 Diseño inseguro   | La validación del cliente es ayuda, no control: el servidor repite todas las reglas. Un fallo nunca se presenta como éxito ni como vacío |
| A06 Componentes       | Sin dependencias nuevas                                                                                                                  |
| A07 Autenticación     | El `401` sigue en un solo sitio; no hay sondeo que renueve la caducidad                                                                  |
| A08 Integridad        | La lista se valida contra el contrato antes de pintarla                                                                                  |
| A09 Registro          | Ni los textos ni los errores se escriben en la consola; el `message` de la API no se muestra                                             |
| A02, A05, A10         | Sin cambios: no hay cifrado, configuración ni peticiones a otros destinos                                                                |

## Risks / Trade-offs

- [Ante un `404` se pierde lo escrito en esa edición] → ya no hay dónde guardarlo; el mensaje lo explica. Hoy no se puede eliminar un objetivo desde la aplicación.
- [Un guardado sin respuesta bloquea su formulario hasta que el navegador se rinde] → el resto de la pestaña y las demás siguen disponibles.
- [Sin conexión se ven a la vez el mensaje de guardado y el error de carga] → los dos son ciertos y se resuelven por separado.
- [Dos guardados a la vez: el segundo cancela la recarga del primero, que puede mostrar un instante el valor anterior] → la recarga del segundo lo corrige.
- [Al volver a la pestaña tras guardar desde otra se ve un instante la lista anterior] → se vuelve a pedir al montarse.
- [El objetivo nuevo aparece al final y puede quedar fuera de la pantalla] → el mensaje de éxito lo confirma; el orden es el de la API.
- [Aceptado: si un `PATCH` falla pero se había guardado y su recarga también falla, la copia al volver a editar es antigua; cancelar y editar puede cerrar sin enviar. Igual al abrir la edición antes de que llegue la recarga] → la lista avisa de que puede no ser actual, y se corrige al recargar.
- [Aceptado: una recarga que no responde mantiene el formulario en "Guardando…" tras el mensaje de éxito. Tras un fallo, el texto dentro del formulario y el desplazamiento también esperan a que termine la recarga; mientras, solo se ve el mensaje emergente] → cambiar de pestaña lo libera.
- [Un mensaje de más de cuatro líneas, o ampliado, podría tapar en parte el control] → los textos actuales ocupan como mucho tres a 360 px.
- [jsdom no reproduce del todo el foco ni la disposición de un navegador] → tarea 5.3.
