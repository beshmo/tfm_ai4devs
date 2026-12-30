# Proposal

## Why

Un cuerpo JSON con un `charset` o un `Content-Encoding` que la API no admite, o comprimido e ilegible, responde `500 INTERNAL_ERROR` y se registra como fallo del servidor. Es un error de quien llama, y ocurre también en `POST /api/auth/login` sin sesión: cualquiera puede llenar el registro de errores falsos (OWASP A09). Quedó pendiente en la revisión de E5-1.2.

## What Changes

- Un `charset` o un `Content-Encoding` no admitidos responden `415 UNSUPPORTED_MEDIA_TYPE`, también en una petición de formulario vacía (`Content-Length: 0`).
- Un cuerpo comprimido ilegible (no es gzip, está truncado) y los demás `400` del lector de cuerpos responden `400 VALIDATION_FAILED`, sin `details`.
- En los dos casos el mensaje es fijo, no repite lo recibido y no se registra como error del servidor.
- `docs/api/openapi.yaml` recoge estos rechazos y declara `413` y `415` en `POST /auth/login`, y `400`, `413` y `415` en `POST /auth/logout`, que faltaban.

No cambian: el gzip válido, los `charset` de la familia UTF, el `413` (también si se supera el límite al descomprimir), el JSON mal formado, el `Content-Type` que no es JSON y los fallos del servidor al leer el cuerpo (los `5xx` del lector y la falta de memoria al descomprimir), que son `500 INTERNAL_ERROR` y se registran.

Fuera de alcance, para otro change: limitar la lista `details` y registrar el SQLSTATE de las restricciones incumplidas.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `api-skeleton`: el `415` cubre también `charset` y `Content-Encoding`, y se define la respuesta a un cuerpo ilegible.
- `client-date`: el cuerpo ilegible se suma a los rechazos de transporte que pueden ocurrir antes que la comprobación de sesión.

## Impact

- Código: `apps/api/src/interface/errors/` (`json-body-error.middleware.ts` y `all-exceptions.filter.ts`), `apps/api/src/interface/configure-app.ts` y tests de `apps/api`.
- API: cambia el estado de peticiones que ya fallaban. Sin códigos de error nuevos.
- Documentación: `docs/api/openapi.yaml` y una línea de `CLAUDE.md`.
- Sin migraciones, dependencias nuevas ni cambios en la web.
