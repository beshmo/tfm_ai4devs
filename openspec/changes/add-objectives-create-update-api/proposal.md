# Proposal

## Why

La tabla `objective` ya existe (E5-1.1), pero nadie puede escribir en ella salvo el _seed_: falta la API para dar de alta y editar objetivos (RF-27, RF-28). Es además la primera escritura fuera de `/auth`, así que el ticket E5-1.2 carga con dos piezas que reutilizan todas las siguientes: el tipo `CalendarDate` y la validación de `X-Client-Date` (RNF-4, D-3).

## What Changes

- `POST /api/objectives` (`201` con `Location`) y `PATCH /api/objectives/{id}` (`200`), según `createObjective` y `updateObjective` de `docs/api/openapi.yaml`, limitados a la usuaria de la sesión; un objetivo ajeno responde igual que uno inexistente (`404`).
- Entidad `Objective`, casos de uso `CreateObjective` y `UpdateObjective`, y repositorio con Prisma.
- Contratos zod de objetivos en `@diario/shared/contracts`.
- `CalendarDate` en `packages/shared`, publicado en un punto de entrada nuevo, `@diario/shared/kernel`, sin dependencias y utilizable desde el dominio.
- Validación global de `X-Client-Date` en toda escritura fuera de `/api/auth`: ±1 día respecto a la fecha UTC del servidor, o `400 CLIENT_DATE_INVALID`.
- El registro de errores del servidor deja de incluir el mensaje de los errores de la base de datos, que puede contener el texto de la usuaria.
- `docs/api/openapi.yaml` precisa el recorte, la medida de longitudes y el tratamiento de los textos opcionales vacíos.

Los tres contadores de la respuesta valen 0: todavía no existe la tabla `task`. E5-1.3 los sustituye por el cálculo real.

Fuera de alcance: `GET /api/objectives` y el cálculo de contadores (E5-1.3); envío de la cabecera desde la web e interfaz (E5-1.4 y E5-1.5); archivar, restaurar y eliminar (E5-2); tabla `task` (E4-1.1); aritmética de meses y periodos (E6-1).

Dos comportamientos no están fijados en las fuentes y este change los propone, **pendientes de confirmación de la propietaria**: guardar como `null` los textos opcionales vacíos y permitir editar un objetivo archivado (`design.md`, "Pendiente de confirmar").

## Capabilities

### New Capabilities

- `objective-management`: alta y edición de los objetivos de la usuaria autenticada a través de la API.
- `client-date`: fecha local del navegador en las escrituras, su margen de validez y su orden respecto a las demás comprobaciones.
- `calendar-date`: fecha de calendario sin hora ni zona, común a la API y la web.

### Modified Capabilities

- `api-skeleton`: el registro de errores no guarda contenido de los registros de la usuaria.
- `monorepo-structure`: `packages/shared` publica `kernel` y `contracts` como puntos de entrada separados, y `kernel` no tiene dependencias.

## Impact

- Código: `packages/shared` (`src/kernel`, `src/contracts`, `package.json`), `apps/api/src` (las cuatro capas, `AppModule`, `AuthModule`), `eslint.config.mts`, `apps/api/scripts/check-image.sh` y tests. En `apps/web` solo un test de importación.
- API: dos operaciones nuevas. Las de `/api/auth` y las lecturas no cambian y siguen sin exigir la cabecera.
- Base de datos: sin migraciones. Dependencias: ninguna nueva.
- Documentación: `docs/api/openapi.yaml`, `docs/arquitectura.md` §7, `CLAUDE.md` y una nota en el ticket E5-1.3.
- Seguridad (OWASP): A01 (aislamiento y `404` idéntico), A03 (consultas parametrizadas), A04 (entrada estricta y acotada), A09 (registro sin contenido). Análisis en `design.md`.
