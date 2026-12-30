# Design

## Context

Motivación: `proposal.md`; requisitos: `specs/`. Estado de partida, comprobado con body-parser 2.4.0:

- `configureApp` monta `requireJsonContentType` → parser JSON → `replaceJsonBodyError` → filtro global. Además, Nest añade en `init()` su propio parser `urlencoded`, detrás de `replaceJsonBodyError`: sus errores van directos al filtro. `requireJsonContentType` deja pasar `Content-Length: 0`, pero el parser sí lee esas peticiones, así que un formulario vacío con `charset` o `Content-Encoding` no admitidos (o `gzip`) acababa en `500`, también en el login sin sesión.
- El middleware solo traduce `entity.parse.failed`, y el filtro solo reconoce `entity.too.large`; cualquier otro error del parser acaba en `500` y en el registro.
- El parser emite errores con `status`:

| Caso                                                 | `status` | `type`                                    |
| ---------------------------------------------------- | -------- | ----------------------------------------- |
| `charset` no admitido (`iso-8859-1`, `utf-foo`)      | 415      | `charset.unsupported`                     |
| `Content-Encoding` no admitido (`foo`, `gzip, gzip`) | 415      | `encoding.unsupported`                    |
| Compresión corrupta, truncada o vacía                | 400      | ninguno                                   |
| Longitud distinta de la declarada, petición cortada  | 400      | `request.size.invalid`, `request.aborted` |
| JSON mal formado                                     | 400      | `entity.parse.failed`                     |
| Más de 100 kB, también al descomprimir               | 413      | `entity.too.large`                        |
| Fallo del servidor                                   | 5xx      | `stream.*`                                |
| Falta de memoria al descomprimir                     | 400      | ninguno                                   |

- El último caso es un fallo del servidor con `status` 400: body-parser envuelve así cualquier error sin `status` del flujo de descompresión y conserva su `code`.

- Los mensajes del `415` citan el valor recibido.

## Goals / Non-Goals

**Goals:** que ningún `400` ni `415` del parser llegue al filtro como error inesperado, tampoco los que añada una versión futura.

**Non-Goals:** cambiar qué se admite, los límites o el orden de las comprobaciones.

## Decisions

### 1. Traducir en el middleware que sigue al parser, por `status`

`replaceJsonBodyError` decide en este orden:

1. Es una `HttpException` → pasa intacta. Es el `415` de `requireJsonContentType`, que también llega aquí; va primero porque esas excepciones tienen `status` en ejecución.
2. `type` `entity.parse.failed` → `InvalidJsonBodyException`, como hoy.
3. `status` 415 → `UnsupportedMediaTypeException` de Nest.
4. `status` 400 con un `code` que no indique falta de memoria → `UnreadableBodyException`, nueva, junto a `InvalidJsonBodyException`.
5. Lo demás (`413`, `5xx`, errores sin `status` y los `400` por falta de memoria) → pasa intacto y el filtro lo trata como hoy. Un `400` que llega intacto no es una `HttpException`, así que responde `500` y se registra.

Se usa `status` y no `type` porque los errores de descompresión no llevan `type`, y su `code` varía según el algoritmo.

La excepción de memoria sí mira el `code`, con una expresión anclada a los tres de Node 22: `Z_MEM_ERROR` (zlib), `ZSTD_error_memory_allocation` (zstd) y `ERR__ERROR_ALLOC_*` (brotli, con doble guion bajo). Los códigos de datos corruptos (`Z_DATA_ERROR`, `Z_BUF_ERROR`, `ERR__ERROR_FORMAT_*`, `ZSTD_error_prefix_unknown`) siguen dando `400`.

Alternativa: ampliar `bodyParserError` en el filtro. Se descarta porque el filtro ve errores de toda la aplicación, y fiarse allí de un `status` cualquiera podría disfrazar de `4xx` un fallo interno. Tras el parser, el origen está acotado. El `413` se queda en el filtro, donde ya funciona: moverlo no arregla nada.

### 2. Mensajes fijos

- `415`: el que ya usa el filtro para ese estado, `Unsupported Media Type`. No hace falta tocarlo.
- `400`: `Request body could not be read`. `UnreadableBodyException` se añade a `publicMessage`, que solo respeta los mensajes de excepciones propias; sin eso saldría `Bad request`.

### 3. Montar el parser `urlencoded` antes de `replaceJsonBodyError`

`configureApp` lo registra con `useBodyParser("urlencoded", ...)` tras el de JSON. Nest ve que `urlencodedParser` ya está montado y no añade otro al final, así que sus errores pasan por la misma traducción. Como el parser queda también delante de la sesión, el rechazo de un formulario vacío ya no la renueva (antes el parser de Nest actuaba después de `express-session`); un test de contrato lo fija. Un formulario con contenido sigue recibiendo `415` antes de llegar al parser; un formulario vacío sin esas cabeceras y un POST vacío sin `Content-Type` responden como antes.

Alternativas descartadas:

- `bodyParser: false` al crear la aplicación: habría que repetirlo en `main.ts` y en cada helper de test.
- Cambiar `hasBody` para que `Content-Length: 0` cuente como cuerpo: rompería los POST vacíos, como el logout.

### 4. OWASP

- **A05**: ni la respuesta ni el registro repiten cabeceras o cuerpo.
- **A07**: el rechazo ocurre antes del controlador de login; no comprueba credenciales ni cuenta para el bloqueo.
- **A09**: el registro de errores deja de recoger peticiones defectuosas, que se podían provocar sin sesión. Los `5xx` se siguen registrando.
- **A04**: el límite de 100 kB se sigue aplicando al contenido descomprimido; un test lo fija.
- **A01, A02, A03, A06, A08, A10**: sin efecto. No hay datos, consultas, dependencias ni llamadas salientes nuevas.

## Risks / Trade-offs

- [Un cambio de versión de body-parser altera `status`] → los tests de contrato usan el parser real y fallarían.
- [Los `5xx` del parser no se pueden provocar por HTTP] → se prueban en un test unitario del middleware; que el filtro responde `500` y registra lo inesperado ya está cubierto.
