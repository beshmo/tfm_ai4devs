import type { TaskWithActivity } from "./task-with-activity";

/** Every operation is scoped to the owner: there is no access by id alone (RF-3). */
export interface TaskRepository {
  /** All the user's tasks, in no guaranteed order. */
  list(userId: string): Promise<TaskWithActivity[]>;
}
