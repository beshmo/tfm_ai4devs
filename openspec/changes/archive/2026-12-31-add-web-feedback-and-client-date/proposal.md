# Proposal

## Why

La API rechaza con `400 CLIENT_DATE_INVALID` toda escritura sin `X-Client-Date` (E5-1.2) y la web todavía no la envía. Además, la primera pestaña con contenido (E5-1.5) y todas las siguientes necesitan los mismos mensajes de éxito, error y carga (RF-5, RF-6). Este change (ticket E5-1.4) construye esas piezas comunes antes que las pantallas que las usan.

## What Changes

- El cliente HTTP añade `X-Client-Date` con la fecha local del navegador a cada escritura fuera de `/auth`.
- `ToastHost` en `AppShell`: mensajes breves de éxito y de error, accesibles, que no pasan de una sesión a otra, y una ayuda para los textos que empiezan por "No se pudo guardar".
- `LoadingState`, `LoadError` (con "Reintentar") y `EmptyState`, y una pieza que elige entre ellos y los datos a partir de la consulta, de modo que el vacío solo se ve cuando el servidor ha respondido que no hay datos.
- Las consultas y mutaciones fallan enseguida, sin reintentos automáticos ni esperas por falta de red, para que el error se muestre.
- `AuthGate` pasa a usar `LoadingState` y `LoadError`, con los mismos textos y comportamiento.

**Fuera de alcance:** el contenido de las pestañas, incluido Objetivos (E5-1.5); `InlineConfirm`; los contadores de la cabecera; tests E2E y 360 px (E1-2); el issue #52; cambios en la API. Las pestañas siguen vacías: las piezas se prueban con componentes de prueba.

## Capabilities

### New Capabilities

- `web-feedback`: mensajes de acción y estados de carga, error y vacío comunes a todas las pestañas.

### Modified Capabilities

- `web-http-client`: nuevo requisito, la fecha local en las escrituras.

## Impact

- `apps/web`: `src/api/client.ts`, `src/shared/` (nuevo contenido), `src/app/` (`AppShell`, `AuthGate`, `api-client.ts`, `messages.ts`, `app.css`) y `vite.config.ts`.
- `CLAUDE.md` y `docs/arquitectura.md` §6.
- Sin dependencias nuevas. Sin cambios en `apps/api`, `packages/shared` ni el contrato HTTP.
