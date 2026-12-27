# Design

## Context

Motivación y alcance: `proposal.md`; requisitos: `specs/`. La forma de la tabla está aprobada en `docs/modelo-de-datos.md` (§3.4, §4, §5, §8; DM-2, DM-5, DM-7) y en ADR-0004, y este change no la rediseña.

Estado actual que condiciona el cambio:

- Hay una sola migración (`add_auth`). Prisma está fijado en la 6 y PostgreSQL en `postgres:17-alpine`.
- `prisma/seed.ts` se ejecuta en cada despliegue (`migrate-seed`) dentro de la imagen `api`, que no lleva `src/`. `seedUser` busca y crea por `username` y hoy devuelve solo el resultado, no el `id`.
- `resetDatabase()` enumera las tablas de `public` y las trunca con `CASCADE`, así que incluye `objective` sin cambios.

Los comportamientos de Prisma y PostgreSQL marcados como "comprobado" se probaron al redactar este diseño, con las versiones del repositorio y una base desechable.

## Goals / Non-Goals

**Goals:**

- Que la base sostenga por sí sola las reglas de la tabla, con un test por restricción.
- Un _seed_ que se pueda repetir en cada despliegue sin pisar el trabajo de las usuarias.

**Non-Goals:**

- Validar el título para la interfaz o la API: esa regla y su mensaje van en E5-1.2.
- Datos semilla para el informe (objetivo archivado con trabajo, empates): crecen con las historias que los necesitan.

## Decisions

1. **Modelo Prisma igual que §4, sin `tasks Task[]`.** `Task` no existe todavía y Prisma no valida una relación a un modelo ausente; E4-1.1 la añadirá, y como es solo el lado inverso no cambiará la tabla. `AppUser` gana `objectives Objective[]`, también sin efecto en la base.
2. **`CHECK` añadido a mano a la migración.** Se genera con `prisma migrate dev --create-only --name add_objectives` y se añade al final `CONSTRAINT "objective_title_not_blank" CHECK (btrim("title") <> '')`. Prisma no representa los `CHECK`: la comparación de deriva sigue sin diferencias (comprobado), y por lo mismo **no avisaría si faltara**. Lo protegen los tests de título en blanco, no el de deriva. Alternativa: validar solo en la aplicación; se descarta porque §5 lo pide como red de seguridad.
3. **El _seed_ usa `upsert` por `id` fijo con `update: {}`.** Crea si falta y no toca nada si existe; con `update` vacío Prisma no emite ningún `UPDATE`, así que `@updatedAt` no se mueve (comprobado). Alternativa: `update` con los valores del _seed_; se descarta porque cada despliegue revertiría las ediciones que permite E5-1.2. Alternativa: `createMany` con `skipDuplicates`; equivale, pero se aparta del `upsert` de §9 y también silenciaría otros conflictos de unicidad.
4. **La dueña es la fila real, no el UUID supuesto.** `seedUser` pasa a devolver también el `id` de la fila (la existente o la recién escrita) y los objetivos se crean con él. Si una base ya tuviera una `demo` con otro `id`, usar `SEED_USERS.demo.id` rompería la foránea. `runSeed` conserva su firma, su `SeedResult` y la salida por consola, de los que dependen los tests actuales y `isolation.ts`.
5. **Contenido mínimo, en español por ser contenido de producto.** Vive en `prisma/seed.ts` como constante exportada `SEED_OBJECTIVES`, para que los tests no repitan los UUID:

   | Usuaria | `id`                                   | Título                               | Descripción                                                                    | Cómo se mide                                                  |
   | ------- | -------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------- |
   | `demo`  | `6b975d6e-fce7-4003-88f0-d8d05ea4c02a` | Reducir el tiempo de respuesta       | Atender antes las incidencias que llegan al equipo y dejar escrita la solución | Mediana de primera respuesta por debajo de 4 horas laborables |
   | `demo`  | `6ab5d371-d1a5-4260-a17e-acef32e12069` | Compartir conocimiento con el equipo | —                                                                              | —                                                             |
   | `demo2` | `5aefe958-cd94-465a-9ba9-bd27f649d595` | Mejorar la documentación interna     | —                                                                              | —                                                             |

   El segundo de `demo` reproduce un objetivo creado en línea (criterio 3 de E5-1). El de `demo2` basta para probar el aislamiento.

6. **Sin transacción que abarque todo el _seed_.** Si falla a medias, repetirlo completa lo que falte. La validación de contraseñas sigue siendo lo primero, así que sin ellas tampoco se escribe ningún objetivo.
7. **Los tests de restricciones usan SQL directo parametrizado** (`$executeRaw` con plantilla) y comprueban el código de PostgreSQL y, en el `CHECK`, el nombre de la restricción, para no dar por buena otra causa de rechazo. `updated_at` no tiene valor por defecto: el SQL de los tests debe indicarlo, o fallaría por `23502` sin probar lo que pretende.

   | Caso                                          | Código esperado (comprobado en PostgreSQL 17) |
   | --------------------------------------------- | --------------------------------------------- |
   | Título vacío o de solo espacios               | `23514`, `objective_title_not_blank`          |
   | Título ausente                                | `23502`                                       |
   | Título de 201 caracteres distintos de espacio | `22001`                                       |
   | Usuaria inexistente; borrar una con objetivos | `23503`, `objective_user_id_fkey`             |

### Efecto en los tests existentes

Revisados todos los usos de `resetDatabase`, `runSeed` y los borrados de `app_user`:

| Fichero (`apps/api/test/integration/`)                                                                                                                           | Efecto                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `seed.int-spec.ts`, "recovers the users after the table is emptied"                                                                                              | **Se rompe**: su `DELETE FROM app_user` choca con `RESTRICT`. Debe borrar antes `objective` |
| `migrations.int-spec.ts`                                                                                                                                         | No se rompe (`arrayContaining`); se amplía con `objective`                                  |
| `seed-main.int-spec.ts`                                                                                                                                          | No se rompe; se amplía para comprobar que sin contraseñas tampoco se escriben objetivos     |
| `support/isolation.ts`, `isolation/identity`, `app-user`, `auth-session`, `password-hasher`, `session-expiry`, `session-table`, `user-repository`, `database.ts` | Sin cambios: limpian con `resetDatabase()` (`TRUNCATE … CASCADE`) y ninguno borra usuarias  |

### OWASP Top 10 (ADR-0002)

| Categoría | Aplicación en este change                                                                                                                                                                            |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01       | `user_id` obligatorio y con foránea: no hay objetivos sin dueña. `UNIQUE (id, user_id)` prepara la foránea compuesta. El filtrado por usuaria y sus tests de `404` llegan con los endpoints (E5-1.2) |
| A02       | Sin cambios en contraseñas; ninguna en código, tests ni documentación                                                                                                                                |
| A03       | El _seed_ usa el cliente de Prisma; los tests, `$executeRaw` parametrizado, nunca `$executeRawUnsafe`                                                                                                |
| A04       | Longitudes acotadas (DM-7) y título no vacío garantizados en la base                                                                                                                                 |
| A05       | Sin configuración nueva                                                                                                                                                                              |
| A06, A08  | Sin dependencias nuevas; migración versionada, que no se edita después de integrarla                                                                                                                 |
| A07       | No aplica: no cambia el acceso                                                                                                                                                                       |
| A09       | Los errores de PostgreSQL incluyen la fila rechazada (`Failing row contains …`). El _seed_ ya imprime solo el nombre del error; se mantiene. E5-1.2 no debe registrar el mensaje original            |
| A10       | No aplica: no hay peticiones salientes                                                                                                                                                               |

## Risks / Trade-offs

- [Un objetivo sembrado que la usuaria elimine (posible desde E5-2) reaparece en el siguiente despliegue] → consecuencia aceptada: el _seed_ no distingue "borrado a propósito" de "volumen perdido", y recuperar lo segundo es su función. Se documenta en `CLAUDE.md` y en §9.
- [Cambiar más adelante los textos del _seed_ no actualiza las bases ya sembradas] → aceptado; es la otra cara de no pisar ediciones.
- [`btrim(title)` solo quita espacios: un título de tabuladores o saltos de línea pasa el `CHECK`] → límite conocido de lo aprobado; la regla completa irá en la aplicación (E5-1.2).
- [PostgreSQL recorta en silencio los espacios finales que excedan de `varchar(n)`, en lugar de rechazarlos] → comportamiento estándar, sin pérdida de texto visible; los tests de longitud usan caracteres que no son espacios.
- [Ninguna usuaria del _seed_ queda sin objetivos, y el criterio 7 de E5-1 (estado vacío) necesita una] → lo preparará el test de E5-1.5, por ejemplo con la API simulada.
- [PostgreSQL 18 cambia el código de un borrado impedido por `RESTRICT` a `23001`] → el compose fija la 17; al subir de versión habrá que ajustar ese test.
- [Varios _seeds_ simultáneos sobre una base sin objetivos pueden terminar con `P2002`: con `update: {}` Prisma hace `SELECT` e `INSERT`, sin `ON CONFLICT`] → no hay duplicados ni daños y repetir el _seed_ lo resuelve; aceptado porque el despliegue lanza un solo `migrate-seed`. Si algún día se ejecuta en paralelo, habrá que serializarlo o reintentar.

## Migration Plan

1. `prisma migrate deploy` crea la tabla y el _seed_ añade los objetivos; en compose y Kubernetes lo hace `migrate-seed`. No hay datos previos que convertir.
2. Retroceso: la versión anterior de la API funciona con la tabla presente, así que basta con desplegarla. Retirar la tabla exige una migración nueva y pierde los objetivos guardados. El _seed_ anterior también funciona, porque no borra usuarias.
3. Si la migración falla, PostgreSQL la deshace, pero Prisma bloquea las siguientes con `P3009`: hay que corregir la causa, ejecutar `prisma migrate resolve --rolled-back 20261227172138_add_objectives` y repetir `migrate deploy`.
