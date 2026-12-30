# Tasks

| Escenario (`specs/`)                               | Tareas   |
| -------------------------------------------------- | -------- |
| Unsupported charset / content encoding             | 1.1, 1.4 |
| Supported charset and content encoding             | 1.1      |
| Wrong content type                                 | 1.1, 1.3 |
| Not in the declared compression / Truncated body   | 1.1, 1.4 |
| Los dos escenarios de login sin sesión             | 1.2, 1.4 |
| Server failure while reading the body              | 1.3, 5.1 |
| Empty form request with unsupported charset (...)  | 4.1, 4.2 |
| Unreadable body before the session (`client-date`) | 1.2, 1.4 |

Los demás escenarios de los requisitos modificados ya tienen test y no cambian.

## 1. Traducción de los errores del parser (TDD)

- [x] 1.1 Ampliar `apps/api/test/errors.e2e-spec.ts`, con `Logger.prototype.error` espiado. Rechazos, comparando el cuerpo entero de la respuesta y comprobando que no se registra nada: `charset` `iso-8859-1`, `foo` y `utf-foo`, y `Content-Encoding: foo` → `415`; `Content-Encoding: gzip` con un cuerpo que no es gzip y con un gzip truncado → `400` con `Request body could not be read` y sin `details`. No regresión: gzip válido, `utf-16` y `utf-7` → `201` con el contenido decodificado; gzip que descomprimido supera 100 kB → `413`. Para enviar un `Buffer`, añadir `.serialize((body) => body)`: sin eso supertest lo convierte en JSON. Verificación: `pnpm --filter @diario/api test:contract` falla solo en los rechazos, con `500`.
- [x] 1.2 Añadir a `apps/api/test/auth.e2e-spec.ts` el login sin sesión con `charset` no admitido y `Content-Encoding` no admitido (`415`), gzip ilegible (`400`) y cuerpo de más de 100 kB (`413`), sin eventos de acceso fallido; y a `apps/api/test/client-date.e2e-spec.ts`, en "check order", una escritura sin sesión ni fecha con gzip ilegible (`400 VALIDATION_FAILED`). Verificación: fallan con `500` todos menos el `413`.
- [x] 1.3 Escribir `apps/api/src/interface/errors/json-body-error.middleware.spec.ts`: una `HttpException`, un error `413`, uno `5xx` (`stream.not.readable`) y uno sin `status` pasan intactos (misma referencia); `entity.parse.failed` da `InvalidJsonBodyException`; un `400` sin `type`, `request.size.invalid` y `request.aborted` dan `UnreadableBodyException`; un `415` del parser da `UnsupportedMediaTypeException`. Verificación: `pnpm --filter @diario/api test:unit` falla porque no existe `UnreadableBodyException`.
- [x] 1.4 Implementar las decisiones 1 y 2 del diseño en `json-body-error.middleware.ts` (con su comentario actualizado) y añadir `UnreadableBodyException` a `publicMessage` en `all-exceptions.filter.ts`. Verificación: `make test` y `make lint` en verde, sin cambiar ninguna aserción previa.

## 2. Documentación

- [x] 2.1 Actualizar `docs/api/openapi.yaml`: la respuesta `UnsupportedMediaType`, la fila `415` de la tabla de errores y la convención "JSON only" cubren `charset` y `Content-Encoding`; la fila `VALIDATION_FAILED` cubre el cuerpo que no se puede leer; `POST /auth/login` declara `413` y `415` con las respuestas comunes. Verificación: `make format-check` pasa, el YAML se carga sin error y las dos referencias existen en `components/responses`.
- [x] 2.2 En `CLAUDE.md`, "Client date", añadir el cuerpo ilegible al orden de comprobaciones ("Check order"). Verificación: coincide con `specs/client-date/spec.md` y `make format-check` pasa.

## 3. Comprobación final

- [x] 3.1 Ejecutar `make validate`, `make test`, `make test-integration-ci` y `openspec validate fix-unsupported-body-encoding --strict`. Verificación: los cuatro terminan sin errores.

## 4. Incidencias de la verificación

- [x] 4.1 Añadir a `apps/api/test/errors.e2e-spec.ts` la petición de formulario vacía (`Content-Length: 0`) con `charset` no admitido y `Content-Encoding: foo` (`415`) y `gzip` (`400`), comparando el cuerpo entero y sin registro; y la no regresión: formulario vacío sin esas cabeceras y POST vacío sin `Content-Type` aceptados, formulario con contenido → `415`. Añadir a `apps/api/test/auth.e2e-spec.ts` el login sin sesión con formulario vacío y `charset` no admitido (`415`). Verificación: los rechazos nuevos fallan con `500`.
- [x] 4.2 Implementar la decisión 3 del diseño en `configure-app.ts`. Verificación: `pnpm --filter @diario/api test:contract` en verde.
- [x] 4.3 En `apps/api/test/auth.e2e-spec.ts`, los casos `415` de "rejects a login without session" envían `demo` con una contraseña errónea generada, para que "no cuenta" pruebe algo. Verificación: el test pasa.
- [x] 4.4 Ejecutar `make validate`, `make test`, `make test-integration-ci` y `openspec validate fix-unsupported-body-encoding --strict`. Verificación: los cuatro terminan sin errores.

## 5. Incidencias de la revisión

- [x] 5.1 Falta de memoria al descomprimir: en `json-body-error.middleware.spec.ts`, los tres códigos de memoria pasan intactos y los de datos corruptos dan `UnreadableBodyException`; en `errors.e2e-spec.ts`, un `Z_MEM_ERROR` inyectado en el flujo gzip responde `500 INTERNAL_ERROR` y se registra. Implementar la excepción de la decisión 1. Verificación: los tests nuevos de memoria fallan con `400` antes del cambio y pasan después.
- [x] 5.2 Añadir a `apps/api/test/session-expiry.e2e-spec.ts` que una escritura con sesión y `Content-Encoding: foo`, con cuerpo o como formulario vacío, responde `415` sin `Set-Cookie`. Verificación: falla al montar `configureSession` antes que `configureApp` en `test/helpers.ts`, y pasa al restaurarlo.
- [x] 5.3 Declarar `400`, `413` y `415` en `POST /auth/logout` en `docs/api/openapi.yaml`. Verificación: los tres se reproducen contra la aplicación y `make format-check` pasa.
- [x] 5.4 Ejecutar `make validate`, `make test`, `make test-integration-ci` y `openspec validate fix-unsupported-body-encoding --strict`. Verificación: los cuatro terminan sin errores.
