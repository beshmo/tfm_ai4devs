import type { TaskRepository } from "../../domain/task/task-repository";
import {
  compareByActivity,
  type TaskWithActivity,
} from "../../domain/task/task-with-activity";

export interface ListTasksQuery {
  userId: string;
}

export class ListTasks {
  constructor(private readonly tasks: TaskRepository) {}

  async execute({ userId }: ListTasksQuery): Promise<TaskWithActivity[]> {
    const tasks = await this.tasks.list(userId);
    return [...tasks].sort(compareByActivity);
  }
}
