# Tasks

| Escenario (`specs/api-skeleton`)         | Tareas        |
| ---------------------------------------- | ------------- |
| Too many invalid fields                  | 1.1, 1.2, 1.3 |
| Over-long property name                  | 1.1, 1.2, 1.3 |
| Property name with emojis over the limit | 1.1, 1.3      |
| Details within the limits                | 1.1, 1.3      |
| Violated check constraint                | 2.1, 2.2, 2.3 |
| User text that imitates an error code    | 2.1, 2.2, 2.3 |
| Database error without a valid SQLSTATE  | 2.1, 2.2, 2.3 |

"Database failure while saving" y "Other unexpected failure" ya tienen test y no cambian.

## 1. Límites de `details` (TDD)

- [x] 1.1 Escribir `apps/api/src/interface/errors/validation-failed.exception.spec.ts`: con 21 entradas quedan las 20 primeras en orden; con 20 y `path` de 100 caracteres no cambia nada; un `path` de 101 letras queda en 100; uno de 101 emojis queda en 100 emojis enteros; y uno de una letra seguida de 100 emojis queda en la letra y 99 emojis. El `message` de cada entrada y el general no cambian. Verificación: `pnpm --filter @diario/api test:unit` falla solo en los casos que superan un límite.
- [x] 1.2 Añadir a `apps/api/test/auth.e2e-spec.ts` el login sin sesión con 9000 propiedades desconocidas y con una de 90 kB, los dos por debajo de 100 kB: `400 VALIDATION_FAILED`, `Request validation failed`, y 20 entradas o un `path` de 100 caracteres. Verificación: `pnpm --filter @diario/api test:contract` falla en los dos.
- [x] 1.3 Implementar la decisión 1 del diseño en `validation-failed.exception.ts`, sin tocar `ZodValidationPipe`. Verificación: 1.1 y 1.2 en verde, sin cambiar ninguna aserción previa.
- [x] 1.4 En `docs/api/openapi.yaml`, esquema `Error`: `maxItems: 20` en `details` y `maxLength: 100` en `path`, con una descripción que diga que se conservan las primeras entradas y que un `path` más largo se corta. En la respuesta común `BadRequest`, mencionar el JSON mal formado y el cuerpo ilegible. Verificación: el YAML se carga sin error y `make format-check` pasa.
- [x] 1.5 En `CLAUDE.md`, junto a la regla de los mensajes de error ("Client date"), añadir que `ValidationFailedException` limita `details` a 20 entradas y 100 caracteres por `path`, y que de un error de Prisma se registran solo nombre, código, SQLSTATE y posiciones. Verificación: coincide con `specs/` y `make format-check` pasa.

## 2. SQLSTATE en el registro (TDD)

- [x] 2.1 Ampliar `apps/api/test/errors.e2e-spec.ts` ("server log" y el controlador `db-probe`) con errores imitados que copien el formato real descrito en el diseño. Se registra `SQLSTATE 23514` con: el mensaje de un `CHECK`; ese mensaje con texto de la usuaria que imita `PostgresError { code: "99999" }`, con las comillas escapadas y sin escapar; y `P2010` con `meta.code`. No se registra ningún SQLSTATE con: `P2010` sin `meta` o con `meta.code` no válido (minúsculas, 4 o 6 caracteres, salto de línea, no texto); un primer código no válido en el mensaje seguido de otro válido; `P2002` con `meta`; y `PrismaClientValidationError` cuyo mensaje contiene el patrón. En todos, la respuesta es exactamente `{ code: "INTERNAL_ERROR", message: "Internal server error" }`, y el registro no contiene el texto de la usuaria, el código imitado o descartado ni el nombre de la restricción. Verificación: `pnpm --filter @diario/api test:contract` falla solo en los casos que esperan `SQLSTATE 23514`.
- [x] 2.2 Escribir `apps/api/test/integration/error-log.int-spec.ts` según la decisión 3 del diseño: un título en blanco con el cliente tipado y con SQL directo, y una descripción con un texto reconocible que imita `PostgresError { code: "99999" }`, registran `SQLSTATE 23514` y nada de la fila ni de la restricción; un `username` repetido registra `P2002` sin SQLSTATE. Verificación: `make test-integration-ci` falla solo en los tres primeros.
- [x] 2.3 Implementar la decisión 2 del diseño en `all-exceptions.filter.ts` y actualizar el comentario de `describeForLog`. Verificación: 2.1 y 2.2 en verde, sin cambiar ninguna aserción previa.

## 3. Comprobación final

- [x] 3.1 Ejecutar `make validate`, `make test`, `make test-integration-ci` y `openspec validate harden-error-details-and-logs --strict`. Verificación: los cuatro terminan sin errores.
