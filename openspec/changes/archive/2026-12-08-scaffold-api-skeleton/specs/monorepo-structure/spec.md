# Spec Delta

## REMOVED Requirements

### Requirement: No application code or dependencies

**Reason**: Era una restricción solo del scaffolding de carpetas inicial. A partir de `apps/api` (E1-1.1) el repositorio incorpora código, dependencias y scripts por paquete, y el script `test` raíz deja de ser un marcador.

**Migration**: Sin migración. El comportamiento de la API se especifica en `api-skeleton`; `pnpm eslint .`, `pnpm prettier --check .` y `pnpm test` siguen siendo las comprobaciones de calidad.
