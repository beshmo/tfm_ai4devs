# Proposal

## Why

Dos pendientes de la revisión de E5-1.2 en el tratamiento de errores de la API:

- La lista `details` de un `400` crece con lo que se envía: un cuerpo de menos de 100 kB con 9000 claves desconocidas devuelve 458 kB, y una clave de 90 kB se repite entera. Ocurre también en el login sin sesión.
- Cuando PostgreSQL rechaza una escritura por un `CHECK`, el registro solo dice `PrismaClientUnknownRequestError`: no permite distinguir una restricción incumplida de otro fallo.

## What Changes

- `details` lleva como máximo 20 entradas, las primeras y en su orden, y cada `path` como máximo 100 caracteres Unicode. El `message` general no cambia y no hay campos ni códigos nuevos.
- El registro de un error de base de datos añade el SQLSTATE cuando Prisma lo expone. Sigue sin incluir el mensaje, el detalle, `meta` ni el nombre de la restricción. La respuesta sigue siendo `500 INTERNAL_ERROR`.
- `docs/api/openapi.yaml` declara los dos límites en el esquema `Error`, y la descripción de la respuesta común `BadRequest` menciona el JSON mal formado y el cuerpo ilegible, que ya responden `400`.

Fuera de alcance: avisar al cliente de que la lista está recortada, traducir restricciones incumplidas a `4xx` y registrar el SQLSTATE de los errores en los que Prisma no lo expone (`P2002`, `P2003`, `P2000`), que conservan su código de Prisma.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `api-skeleton`: límites de `details` en los errores de validación, y SQLSTATE en el registro de errores de base de datos.

## Impact

- Código: `apps/api/src/interface/errors/` (`validation-failed.exception.ts` y `all-exceptions.filter.ts`) y tests de `apps/api`.
- API: solo cambian las respuestas `400` que superaban los límites.
- Web: sin cambios. `apps/web/src/api/client.ts` guarda `details` sin interpretarlo y ninguna pantalla lo usa.
- Documentación: `docs/api/openapi.yaml` y una línea de `CLAUDE.md`.
- Sin migraciones ni dependencias nuevas.
