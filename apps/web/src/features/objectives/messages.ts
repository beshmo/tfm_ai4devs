import type { Objective } from "@diario/shared/contracts";

function count(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}`;
}

/** Interface texts of the objectives tab. */
export const messages = {
  title: "Objetivos",
  newObjective: "+ Nuevo objetivo",
  newFormName: "Nuevo objetivo",
  edit: "Editar",
  editName: (title: string) => `Editar: ${title}`,
  save: "Guardar",
  saving: "Guardando…",
  cancel: "Cancelar",
  saved: "Objetivo guardado.",
  listLabel: "Lista de objetivos",
  empty:
    "Todavía no tienes objetivos. Define los que quieras revisar en tu evaluación: agrupan tus tareas en el «Detalle por objetivo» del informe.",
  titleLabel: "Título",
  descriptionLabel: "Descripción",
  measurementLabel: "Cómo se mide",
  archived: "Archivado",
  titleRequired: "Escribe un título.",
  tooLong: {
    title: "El título no puede tener más de 200 caracteres.",
    description: "La descripción no puede tener más de 2000 caracteres.",
    measurement: "«Cómo se mide» no puede tener más de 2000 caracteres.",
  },
  unsupportedCharacters:
    "Este texto contiene caracteres que no se pueden guardar.",
  invalidText: "Este texto no es válido.",
  /** Reasons that continue "No se pudo guardar:". */
  reviewFields: "revisa los campos marcados.",
  objectiveGone: "este objetivo ya no existe.",
  counts: ({ tasks, completed, achievements }: Objective["counts"]) =>
    [
      count(tasks, "tarea", "tareas"),
      count(completed, "completada", "completadas"),
      count(achievements, "logro", "logros"),
    ].join(" · "),
} as const;
