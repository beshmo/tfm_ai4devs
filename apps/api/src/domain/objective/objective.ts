export interface Objective {
  id: string;
  title: string;
  description: string | null;
  measurement: string | null;
  archived: boolean;
}

export interface ObjectiveCounts {
  tasks: number;
  completed: number;
  achievements: number;
}

/** An objective with its counters over all linked tasks, with no period filter (RF-29). */
export interface ObjectiveWithCounts extends Objective {
  counts: ObjectiveCounts;
}

/** The texts of an objective ready to be stored. */
export interface NewObjective {
  title: string;
  description: string | null;
  measurement: string | null;
}

/** An absent field keeps its value; `null` clears it. */
export type ObjectiveChanges = Partial<NewObjective>;

export interface NewObjectiveInput {
  title: string;
  description?: string | null;
  measurement?: string | null;
}

export type ObjectiveChangesInput = Partial<NewObjectiveInput>;

/** A rule of the objective texts is broken. `field` is empty for the whole input. */
export class InvalidObjectiveError extends Error {
  constructor(
    readonly field: "title" | "",
    message: string,
  ) {
    super(message);
    this.name = "InvalidObjectiveError";
  }
}

function normalizeTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) {
    throw new InvalidObjectiveError("title", "Title must not be blank");
  }
  return trimmed;
}

const normalizeOptionalText = (text: string | null | undefined) =>
  text?.trim() || null;

export function normalizeNewObjective(input: NewObjectiveInput): NewObjective {
  return {
    title: normalizeTitle(input.title),
    description: normalizeOptionalText(input.description),
    measurement: normalizeOptionalText(input.measurement),
  };
}

export function normalizeObjectiveChanges(
  input: ObjectiveChangesInput,
): ObjectiveChanges {
  const changes: ObjectiveChanges = {};
  if (input.title !== undefined) changes.title = normalizeTitle(input.title);
  if (input.description !== undefined) {
    changes.description = normalizeOptionalText(input.description);
  }
  if (input.measurement !== undefined) {
    changes.measurement = normalizeOptionalText(input.measurement);
  }
  if (Object.keys(changes).length === 0) {
    throw new InvalidObjectiveError("", "At least one field must be given");
  }
  return changes;
}
