# Tasks

| Escenario (`specs/`)                               | Tareas   |
| -------------------------------------------------- | -------- |
| Unsupported charset / content encoding             | 1.1, 1.4 |
| Supported charset and content encoding             | 1.1      |
| Wrong content type                                 | 1.1, 1.3 |
| Not in the declared compression / Truncated body   | 1.1, 1.4 |
| Los dos escenarios de login sin sesión             | 1.2, 1.4 |
| Server failure while reading the body              | 1.3      |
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
