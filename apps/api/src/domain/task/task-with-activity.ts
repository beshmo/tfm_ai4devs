import type { CalendarDate, TaskStatus } from "@diario/shared/kernel";
import type { TaskCode } from "./task-code";

export interface TaskObjective {
  id: string;
  title: string;
  archived: boolean;
}

/** A task with the activity derived from the entries that mention it (RF-20). */
export interface TaskWithActivity {
  code: TaskCode;
  title: string;
  status: TaskStatus;
  completedOn: CalendarDate | null;
  isAchievement: boolean;
  objective: TaskObjective | null;
  /** In the order they were entered. */
  skills: string[];
  outcome: string | null;
  evidence: string | null;
  /** Date of the most recent entry; `null` without entries. */
  lastActivityOn: CalendarDate | null;
  entryCount: number;
}

type Ordered = Pick<TaskWithActivity, "code" | "lastActivityOn">;

/**
 * The order of the task list (RF-20): the most recent activity first, then the code.
 * Tasks without entries go last, by code. It is a total order for one user's tasks.
 */
export function compareByActivity(a: Ordered, b: Ordered): number {
  if (a.lastActivityOn && b.lastActivityOn) {
    return (
      b.lastActivityOn.compareTo(a.lastActivityOn) || a.code.compareTo(b.code)
    );
  }
  if (a.lastActivityOn) return -1;
  if (b.lastActivityOn) return 1;
  return a.code.compareTo(b.code);
}
