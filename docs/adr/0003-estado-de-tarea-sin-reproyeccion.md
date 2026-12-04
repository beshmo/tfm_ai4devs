# ADR-0003: Estado de la tarea por fecha de entrada, sin reproyección incondicional

> **Estado:** Aceptada · **Fecha:** 2026-11-30

---

## Contexto

La decisión D-4 de [arquitectura](../arquitectura.md) (§11), aprobada el 2026-11-23, proyecta el estado de la tarea desde su historial de elementos. Como los cambios hechos en la pestaña Tareas no crean elementos (RF-23), reproyectar siempre desde la entrada más reciente los borra: basta con eliminar una mención antigua o rellenar una fecha anterior. Eso incumple RF-14 ("si no era la mención más reciente, su estado y su fecha de finalización no cambian") y RF-12 del [PRD](../prd/mvp.md). Cambiar una decisión aprobada exige un ADR propio; este la sustituye solo en lo que toca al estado y la fecha de finalización.

## Decisión

El estado y la fecha de finalización viven en `task` y una operación del Diario solo los cambia en estos casos:

| Operación                                                      | Cuándo cambian el estado y la fecha de finalización                                                                                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Guardar o fusionar (`PUT`); elemento añadido al editar         | Solo si ninguna entrada con fecha posterior menciona la tarea (RF-10, RF-12)                                                                                                         |
| Elemento conservado al editar (`PATCH`)                        | Solo si ninguna entrada con fecha posterior menciona la tarea **y** el estado enviado difiere del que tenía guardado ese elemento. Corregir solo la nota no pisa un cambio de Tareas |
| Eliminar una entrada (`DELETE`) o quitar un elemento al editar | Solo si era la mención más reciente de la tarea y queda alguna otra; toman entonces el estado y la fecha de la mención restante más reciente (RF-14)                                 |

La comprobación de la mención más reciente se hace antes de borrar las filas. La protección dato a dato con `changedFields` y DM-1 no cambian.

La condición añadida para el elemento conservado es una respuesta de la propietaria (2026-11-30) a un caso que RF-12 no distingue. El resto aplica el PRD tal como está escrito.

## Alternativas consideradas

| Alternativa                                                                              | Por qué se descarta                                                                                                                                 |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mantener D-4: reproyectar siempre desde la entrada más reciente                          | Borra cambios hechos en Tareas al eliminar una mención antigua o rellenar una fecha anterior (incumple RF-12 y RF-14)                               |
| Proteger los cambios de Tareas frente a cualquier fecha pasada                           | Contradice RF-12 ("los cambios hechos desde la pestaña Tareas no son entradas y no activan esta protección") y exige guardar cuándo cambió la tarea |
| Aplicar siempre el estado de un elemento conservado al editar (RF-12 al pie de la letra) | Corregir una errata de la nota revertiría un cambio hecho después en Tareas                                                                         |

## Consecuencias

- Rellenar una fecha anterior a otra mención, o eliminar una mención antigua, ya no revierte un cambio de estado hecho en Tareas.
- **Se asume** que el estado deja de poder reconstruirse desde los elementos: depende también de los cambios de Tareas. Se mitiga con una tabla de casos para TDD ([arquitectura](../arquitectura.md) §9.1).
- **Se asume** lo que fija el PRD: un cambio hecho en Tareas sí se revierte al guardar un elemento sin menciones posteriores (RF-12) y al eliminar la mención más reciente si queda otra (RF-14).
- **Se asume** que reenviar el mismo estado al editar no sirve para reafirmarlo; hay que cambiarlo en Tareas. Recogido en RF-14 y PA-13 del PRD.
