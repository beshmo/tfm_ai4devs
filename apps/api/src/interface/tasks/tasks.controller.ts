import { Controller, Get } from "@nestjs/common";
import type { Task, TaskList } from "@diario/shared/contracts";
import { ListTasks } from "../../application/tasks/list-tasks";
import type { TaskWithActivity } from "../../domain/task/task-with-activity";
import { CurrentUserId } from "../session/current-user-id.decorator";

// Field by field: nothing added to the domain can leak into the response.
const toDto = (task: TaskWithActivity): Task => ({
  code: task.code.toString(),
  title: task.title,
  status: task.status,
  completedOn: task.completedOn?.toString() ?? null,
  isAchievement: task.isAchievement,
  objective: task.objective && {
    id: task.objective.id,
    title: task.objective.title,
    archived: task.objective.archived,
  },
  skills: [...task.skills],
  outcome: task.outcome,
  evidence: task.evidence,
  lastActivityOn: task.lastActivityOn?.toString() ?? null,
  entryCount: task.entryCount,
});

@Controller("tasks")
export class TasksController {
  constructor(private readonly listTasks: ListTasks) {}

  // Query parameters are not read until search and filters exist (E4-5).
  @Get()
  async list(@CurrentUserId() userId: string): Promise<TaskList> {
    const tasks = await this.listTasks.execute({ userId });
    return { items: tasks.map(toDto) };
  }
}
