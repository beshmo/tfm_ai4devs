# ADR-0004: Clave foránea compuesta entre la tarea y su objetivo

> **Estado:** Aceptada · **Fecha:** 2026-11-30

---

## Contexto

La decisión DM-5 del [modelo de datos](../modelo-de-datos.md) (§10), aprobada el 2026-11-23, usa claves foráneas compuestas `(x_id, user_id)` en `entry_item` y `task_skill`, pero deja `task.objective_id` como foránea de una sola columna porque "Prisma no admite una relación opcional compuesta con una columna obligatoria". Ese motivo es falso: un esquema con `fields: [objectiveId, userId]` valida en Prisma 6.19 y 7.10. Con la foránea simple, PostgreSQL acepta una tarea de una usuaria vinculada al objetivo de otra, lo que deja el aislamiento (RF-3, RNF-6 del [PRD](../prd/mvp.md)) solo en manos del código. Cambiar una decisión aprobada exige un ADR propio; este sustituye a DM-5 solo en lo que toca a `task.objective_id`.

## Decisión

La relación entre `task` y `objective` es una clave foránea compuesta: `(objective_id, user_id)` → `objective (id, user_id)`, `ON DELETE RESTRICT`.

- `objective_id` sigue siendo opcional y `user_id`, obligatoria. Con la semántica por defecto de PostgreSQL (`MATCH SIMPLE`), la foránea no se comprueba si `objective_id` es `NULL` ("Sin objetivo").
- El caso de uso sigue buscando el objetivo por `(id, user_id)` y responde `404` si no existe (D-8). La base es la red de seguridad, no la regla.
- El resto de DM-5 no cambia.

## Alternativas consideradas

| Alternativa                                                        | Por qué se descarta                                                                                                         |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Mantener DM-5: foránea de una columna, protegida por código y test | La base acepta el enlace entre usuarias, y el motivo que justificaba la excepción no es cierto                              |
| _Trigger_ que compare las usuarias de la tarea y del objetivo      | Prisma no lo representa y repite a mano lo que la foránea compuesta ya garantiza                                            |
| Foránea compuesta con `ON DELETE SET NULL`                         | Pondría a `NULL` también `user_id`, que es obligatoria, y contradice RF-30: un objetivo con tareas vinculadas no se elimina |

## Consecuencias

- Ningún camino puede vincular una tarea con el objetivo de otra usuaria; un test de integración lo comprueba.
- `UNIQUE (id, user_id)` de `objective` pasa a tener uso real: es el destino de la foránea.
- **Se asume** que la relación de Prisma comparte `userId` entre `user` y `objective`: para quitar el objetivo, el adaptador pone `objectiveId: null` y no usa `disconnect`, que intentaría anular también `userId`.
- No afecta al contrato de la API ni a las migraciones ya escritas (todavía no hay ninguna).
