/** The statuses of a task. This is their only definition (architecture §7). */
export const TASK_STATUSES = ["IN_PROGRESS", "PAUSED", "COMPLETED"] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];
