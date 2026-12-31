import { CalendarDate, type TaskStatus } from "@diario/shared/kernel";
import { TaskCode } from "../../src/domain/task/task-code";
import type { TaskRepository } from "../../src/domain/task/task-repository";
import type {
  TaskObjective,
  TaskWithActivity,
} from "../../src/domain/task/task-with-activity";

/** What a test gives to store a task: only the number and the title are needed. */
export interface StoredTask {
  number: number;
  title: string;
  status?: TaskStatus;
  completedOn?: string;
  isAchievement?: boolean;
  objective?: TaskObjective;
  skills?: string[];
  outcome?: string;
  evidence?: string;
}

/**
 * Test double of the port: keeps tasks and entries in memory, derives the activity
 * from the entries and returns the tasks in the order they were added, so the order
 * of a list never comes from the double.
 */
export class InMemoryTaskRepository implements TaskRepository {
  private readonly tasks: (StoredTask & { userId: string })[] = [];
  private readonly entries: {
    userId: string;
    date: CalendarDate;
    taskNumbers: number[];
  }[] = [];

  addTask(userId: string, task: StoredTask): void {
    this.tasks.push({ ...task, userId });
  }

  /** An entry of the user that mentions the tasks with these numbers. */
  addEntry(userId: string, date: string, ...taskNumbers: number[]): void {
    this.entries.push({
      userId,
      date: CalendarDate.fromIso(date),
      taskNumbers,
    });
  }

  async list(userId: string): Promise<TaskWithActivity[]> {
    return this.tasks
      .filter((task) => task.userId === userId)
      .map((task) => this.withActivity(task));
  }

  private withActivity(
    task: StoredTask & { userId: string },
  ): TaskWithActivity {
    const dates = this.entries
      .filter(
        (entry) =>
          entry.userId === task.userId &&
          entry.taskNumbers.includes(task.number),
      )
      .map((entry) => entry.date)
      .sort((a, b) => b.compareTo(a));
    return {
      code: TaskCode.fromNumber(task.number),
      title: task.title,
      status: task.status ?? "IN_PROGRESS",
      completedOn: task.completedOn
        ? CalendarDate.fromIso(task.completedOn)
        : null,
      isAchievement: task.isAchievement ?? false,
      objective: task.objective ?? null,
      skills: task.skills ?? [],
      outcome: task.outcome ?? null,
      evidence: task.evidence ?? null,
      lastActivityOn: dates[0] ?? null,
      entryCount: dates.length,
    };
  }
}
