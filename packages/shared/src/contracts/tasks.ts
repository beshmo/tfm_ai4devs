import { z } from "zod";
import { CalendarDate, TASK_STATUSES } from "../kernel";

// Mirrors the task schemas of docs/api/openapi.yaml.

const calendarDate = z.string().refine((value) => {
  try {
    CalendarDate.fromIso(value);
    return true;
  } catch {
    return false;
  }
}, "Not a valid calendar date (expected YYYY-MM-DD)");

// A check of the contract: the API builds the codes with `TaskCode`.
const code = z.string().regex(/^T-(?:00[1-9]|0[1-9]\d|[1-9]\d{2,})$/);

const objectiveRef = z.strictObject({
  id: z.guid(),
  title: z.string(),
  archived: z.boolean(),
});

export const TaskSchema = z.strictObject({
  code,
  title: z.string(),
  status: z.enum(TASK_STATUSES),
  completedOn: calendarDate.nullable(),
  isAchievement: z.boolean(),
  objective: objectiveRef.nullable(),
  skills: z.array(z.string()),
  outcome: z.string().nullable(),
  evidence: z.string().nullable(),
  lastActivityOn: calendarDate.nullable(),
  entryCount: z.int().min(0),
});
export type Task = z.infer<typeof TaskSchema>;

export const TaskListSchema = z.strictObject({
  items: z.array(TaskSchema),
});
export type TaskList = z.infer<typeof TaskListSchema>;
