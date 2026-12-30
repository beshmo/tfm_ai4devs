# Tasks

Criterios heredados de [E5-1](../../../../docs/backlog/E5-objetivos/us-crear-y-editar-objetivos.md), en su parte de servidor:

| Criterio o DoD                                          | Tareas                         |
| ------------------------------------------------------- | ------------------------------ |
| 1 · Alta completa                                       | 3.1, 5.1, 6.1, 7.1, 7.3        |
| 2 · Título obligatorio: `400` y nada creado             | 3.1, 5.1, 7.1, 7.3             |
| 4 · Edición                                             | 3.1, 5.1, 6.1, 7.1, 7.3        |
| 9 · Privacidad: `404` sin cambiar el objetivo           | 5.1, 6.1, 7.1, 7.3             |
| `X-Client-Date` ausente o fuera de margen               | 4.1, 4.3, 7.1                  |
| Las dos operaciones en los tests de `401` y aislamiento | 7.1 (`401`), 7.3 (aislamiento) |

Los tests se escriben antes y se ven fallar. `make test` no necesita Docker; los de integración se ejecutan con `make test-integration-ci`, que no toca la base de desarrollo. Ninguna contraseña se escribe en el repositorio.

## 1. Decisiones previas y cableado

- [x] 1.1 Obtener de la propietaria la respuesta a los dos puntos de `design.md`, "Decisiones confirmadas" (textos opcionales vacíos y edición de archivados). Si difiere de la recomendación, actualizar antes specs, diseño y tareas. Verificación: las respuestas quedan escritas en esa sección y `openspec validate add-objectives-create-update-api --strict` pasa.
- [x] 1.2 Reordenar sin cambiar el comportamiento (diseño, decisión 8): `PersistenceModule` y `ClockModule` globales, con `PrismaService` y `CLOCK` fuera de `AuthModule`; `SystemClock` a `infrastructure/clock/`; `ZodValidationPipe` a `interface/validation/`; ajustar los imports de los tests. Verificación: `make test`, `make typecheck` y `make test-integration-ci` en verde, sin cambiar ninguna aserción.

## 2. `CalendarDate` en `@diario/shared/kernel` (TDD)

- [x] 2.1 Escribir `apps/api/test/shared/calendar-date.spec.ts` con los escenarios de `specs/calendar-date/spec.md`, importando de `@diario/shared/kernel`; incluir un caso con `Date` global sustituido por una función que falla y otro que ejecuta el cálculo en procesos hijos con `TZ=Europe/Madrid` y `TZ=UTC`. Añadir una importación de `CalendarDate` a `apps/web/src/shared-package.test.ts`. Verificación: `make test` falla porque el punto de entrada no existe.
- [x] 2.2 Implementar `packages/shared/src/kernel/calendar-date.ts` e `index.ts` (diseño, decisión 1), añadir `./kernel` a `exports` y `typesVersions`, y quitar `kernel/.gitkeep`. Verificación: `make test` y `make typecheck` en verde.
- [x] 2.3 Ampliar `apps/api/test/layer-boundaries.spec.ts`: `@diario/shared/kernel` se acepta en las cuatro capas; en `packages/shared/src/kernel` se rechazan `zod`, otro paquete y `../contracts`, y se acepta un import relativo propio. Verificación: fallan solo los rechazos en `kernel`.
- [x] 2.4 Añadir a `eslint.config.mts` el bloque de `packages/shared/src/kernel/**`. Verificación: los tests de 2.3 y `make lint` pasan.
- [x] 2.5 Hacer que `apps/api/scripts/check-image.sh` compruebe también `require("@diario/shared/kernel")`, y actualizar `docs/arquitectura.md` §7 ("Cómo se consume") y los párrafos de `CLAUDE.md` sobre `packages/shared`. Verificación: `make image-check` pasa.

## 3. Reglas y contratos de objetivos (TDD)

- [x] 3.1 Escribir `apps/api/src/domain/objective/objective.spec.ts` (recorte sin alterar el interior; opcionales ausentes, `null`, vacíos y en blanco; en edición, ausente distinto de `null`; `InvalidObjectiveError` con título en blanco y sin cambios) y `apps/api/src/interface/objectives/objective-contracts.spec.ts` (título ausente, `null`, vacío, en blanco y de 200/201; opcionales de 2000/2001; límites con emojis y con espacios alrededor; NUL y sustituto suelto en cada texto; multilínea aceptado; propiedades desconocidas; edición `{}`; `id` UUID, en mayúsculas y no UUID; respuesta `Objective`). Verificación: `make test-unit` falla porque no existen los módulos.
- [x] 3.2 Implementar `domain/objective/objective.ts` (entidad, `ObjectiveWithCounts`, normalización y `InvalidObjectiveError`), el puerto `objective-repository.ts` y `packages/shared/src/contracts/objectives.ts`, según las decisiones 5 a 7. Verificación: `make test-unit` y `make lint` en verde.

## 4. `X-Client-Date` (TDD)

- [x] 4.1 Escribir `apps/api/src/interface/client-date/client-date.interceptor.spec.ts` con un reloj falso: ausente, vacía, mal formada, repetida, día inexistente, ±1 aceptado y ±2 rechazado a las `23:59:59Z` y `00:00:00Z`, cambio de mes y de año, `GET`/`HEAD`/`OPTIONS` ignorados y `@SkipClientDate()`; y el de `@ClientDate()`, que entrega la `CalendarDate` y falla si el interceptor no actuó. Verificación: `make test-unit` falla porque no existen.
- [x] 4.2 Escribir `apps/api/test/client-date.e2e-spec.ts` con `createTestApp`, `CLOCK` sustituido y un controlador de prueba con `PATCH :id` y esquema: orden `401` → `CLIENT_DATE_INVALID` → `VALIDATION_FAILED`, `415` y `413` antes que la cabecera, error sin el valor recibido, y login, logout, `me` y `health` sin cabecera y con una inválida. Verificación: `make test-contract` falla en los casos de la cabecera.
- [x] 4.3 Implementar `ClientDateInterceptor`, `@SkipClientDate()`, `@ClientDate()` y `ClientDateInvalidException`; traducirla en `AllExceptionsFilter`; registrar el interceptor en `AppModule` y excluir `AuthController` (diseño, decisión 3). Verificación: los tests de 4.1 y 4.2 y los de login pasan con `make test`.
- [x] 4.4 Documentar en `CLAUDE.md` que toda escritura nueva exige la cabecera sin declarar nada, cómo leerla con `@ClientDate()` y que `@SkipClientDate()` es solo para `/api/auth`. Verificación: `make format-check` pasa y los nombres coinciden con el código.

## 5. Casos de uso (TDD)

- [x] 5.1 Escribir `create-objective.spec.ts` y `update-objective.spec.ts` en `apps/api/src/application/objectives/` con un repositorio en memoria: el `userId` llega al repositorio; se guardan los textos normalizados; con título en blanco no se llama al repositorio; la edición pasa solo los campos presentes; `null` del repositorio produce `ResourceNotFoundError`, igual para ajeno e inexistente. Verificación: `make test-unit` falla porque no existen.
- [x] 5.2 Implementar `CreateObjective`, `UpdateObjective` y `application/shared/errors.ts`, y traducir `ResourceNotFoundError` (`404 NOT_FOUND`) e `InvalidObjectiveError` (`400 VALIDATION_FAILED` con detalle) en `mapApplicationError`, con sus tests. Verificación: `make test-unit` y `make lint` en verde.

## 6. Repositorio Prisma (TDD)

- [x] 6.1 Escribir `apps/api/test/integration/objective-repository.int-spec.ts`: alta completa y solo con título; contadores a cero; edición parcial, borrado con `null` y `updated_at` actualizado; objetivo archivado que sigue archivado; `id` ajeno e inexistente devuelven `null` y la fila ajena no cambia en ninguna columna; título de 200 emojis y textos de 2000 guardados enteros. Verificación: `make test-integration-ci` falla porque no existe el repositorio.
- [x] 6.2 Implementar `PrismaObjectiveRepository` con `updateManyAndReturn` y el método único `countsFor`, comentado con lo que debe sustituir E5-1.3 (diseño, decisiones 6 y 7), y proveerlo en `PersistenceModule`. Verificación: `make test-integration-ci` en verde.
- [x] 6.3 Escribir en `apps/api/test/errors.e2e-spec.ts` los escenarios de "Error logs carry no record contents": un error con nombre `PrismaClientUnknownRequestError` y texto reconocible en el mensaje responde `500` sin que ese texto llegue a la respuesta ni al registro, que sí incluye nombre y posición; otro error conserva mensaje y traza en el registro. Verificación: falla solo el caso de la base de datos.
- [x] 6.4 Ajustar `AllExceptionsFilter` (diseño, decisión 9). Verificación: `make test-contract` en verde.

## 7. Operaciones HTTP (TDD)

- [x] 7.1 Escribir `apps/api/test/objectives.e2e-spec.ts` con repositorio en memoria, sesión iniciada y reloj controlado. Alta: `201`, `Location`, cuerpo válido según `ObjectiveSchema`, solo título, título ausente o en blanco → `400` y nada creado, propiedad desconocida, NUL. Edición: `200` parcial, `null`, `{}`, sin cuerpo, título en blanco sin cambios, `id` no UUID con `path` `id`, `404` idéntico para ajeno e inexistente. Las dos: sin sesión → `401` aunque falten cabecera y cuerpo válidos; `X-Client-Date` ausente o a dos días → `400 CLIENT_DATE_INVALID` y nada guardado; `415` y `413`. Añadir las dos rutas a la lista conocida de `session-guard.e2e-spec.ts`, y a `client-date.e2e-spec.ts` un recorrido de las rutas registradas: toda escritura fuera de `/api/auth`, con sesión y sin cabecera, responde `CLIENT_DATE_INVALID`, y hay al menos dos. Verificación: `make test-contract` falla porque las rutas no existen.
- [x] 7.2 Implementar `ObjectivesController` y `ObjectivesModule` y registrarlo en `AppModule`. Verificación: `make test` en verde, incluido el recorrido de rutas sin sesión sin haberlo modificado.
- [x] 7.3 Escribir `apps/api/test/integration/isolation/objectives.int-spec.ts` con `createIsolationContext()`: `demo` edita el objetivo de `demo2` → `expectNotFound`, con el mismo cuerpo que un `id` inexistente y la fila completa sin cambios (leída con Prisma; diseño, decisión 10); y a la inversa. El alta de `demo` con el identificador de `demo2` en la consulta y en una cabecera queda a nombre de `demo`, y `demo2` conserva sus objetivos. Título en blanco y `X-Client-Date` ausente → `400` y el mismo número de filas. Alta y edición completas de extremo a extremo. Verificación: `make test-integration-ci` en verde y, al quitar temporalmente `userId` del filtro del repositorio, el test falla.

## 8. Contrato y documentación

- [x] 8.1 Actualizar `docs/api/openapi.yaml`, "Strict input": las longitudes se miden en caracteres Unicode sobre el texto recortado, y `description` y `measurement` vacíos se guardan como `null` (según 1.1). Verificación: `make format-check` pasa y el texto coincide con `specs/objective-management/spec.md`.
- [x] 8.2 Actualizar "Project state" de `CLAUDE.md` con E5-1.2, y añadir al ticket E5-1.3 de `docs/backlog/E5-objetivos/us-crear-y-editar-objetivos.md` que debe sustituir `countsFor` por el cálculo real también en la respuesta de `PATCH`, y ampliar el aislamiento con `expectUnchanged`. El `README.md` no cambia: ya describe la cabecera y `kernel`. Verificación: `make format-check` pasa.

## 9. Comprobación final

- [x] 9.1 Ejecutar `make validate`, `make test` y `make test-integration-ci`, y `openspec validate add-objectives-create-update-api --strict`. Verificación: los cuatro terminan sin errores.

## Correcciones tras la revisión

- [x] 10.1 (A) Mensajes fijos para toda `HttpException` ajena, de modo que ningún error repita la entrada (JSON mal formado, ruta mal codificada, ruta desconocida); recogerlo en specs, diseño y `CLAUDE.md`. Verificación: los tests HTTP de objetivos y login pasan y el valor enviado no aparece en la respuesta.
- [x] 10.2 (B) `CalendarDate.fromIso` rechaza lo que no sea una cadena. Verificación: `calendar-date.spec.ts` en verde.
- [x] 10.3 (C) ESLint rechaza en `kernel` también `import()` dinámico y como tipo. Verificación: `layer-boundaries.spec.ts` y `make lint` en verde.
- [x] 10.4 (D) Precisar en `specs/api-skeleton/spec.md` cuándo se registra la posición de un error. Verificación: el texto coincide con `errors.e2e-spec.ts`.
- [x] 10.5 (E) El controlador de prueba de `client-date.e2e-spec.ts` recibe `@ClientDate()` y se comprueba su valor por HTTP. Verificación: el test pasa.
- [x] 10.6 (F) Tests HTTP de archivado editable, textos en el límite y descripción y "Cómo se mide" de 2001. Verificación: `objectives.e2e-spec.ts` en verde.
- [x] 10.7 (G) Test HTTP de JSON mal formado con sesión y sin `X-Client-Date`. Verificación: el test pasa.
- [x] 10.8 (H) Mencionar `ClockModule` en `docs/arquitectura.md` §5.2. Verificación: `make format-check` pasa.
- [x] 10.9 (I) Exceptuar las credenciales del login en "Strict input" de `openapi.yaml`. Verificación: coincide con `contracts/auth.ts` y `make format-check` pasa.

## Workflow follow-up

- E5-1.3: contadores reales en la lista y en `PATCH`.
- E5-1.4: la web envía `X-Client-Date` en cada escritura.
- Archivar el change cuando se cumplan los requisitos de revisión del proyecto.
