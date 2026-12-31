import type { CalendarDate } from "@diario/shared/kernel";
import { TaskCode } from "../../domain/task/task-code";
import type { TaskRepository } from "../../domain/task/task-repository";
import type { TaskWithActivity } from "../../domain/task/task-with-activity";
import { toCalendarDate } from "./calendar-date-column";
import type { PrismaService } from "./prisma.service";

const latest = (dates: CalendarDate[]): CalendarDate | null =>
  dates.reduce<CalendarDate | null>(
    (max, date) => (max && max.compareTo(date) >= 0 ? max : date),
    null,
  );

export class PrismaTaskRepository implements TaskRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** One query per table, whatever the number of tasks. */
  async list(userId: string): Promise<TaskWithActivity[]> {
    const rows = await this.prisma.task.findMany({
      where: { userId },
      select: {
        number: true,
        title: true,
        status: true,
        completedOn: true,
        isAchievement: true,
        outcome: true,
        evidence: true,
        objective: { select: { id: true, title: true, archivedAt: true } },
        skills: {
          // The id has no meaning: it only makes ties stable.
          orderBy: [{ position: "asc" }, { skillId: "asc" }],
          select: { skill: { select: { name: true } } },
        },
        // One item per entry: `UNIQUE (entry_id, task_id)`.
        items: { select: { entry: { select: { entryDate: true } } } },
      },
    });
    return rows.map((row) => ({
      code: TaskCode.fromNumber(row.number),
      title: row.title,
      status: row.status,
      completedOn: row.completedOn && toCalendarDate(row.completedOn),
      isAchievement: row.isAchievement,
      objective: row.objective && {
        id: row.objective.id,
        title: row.objective.title,
        archived: row.objective.archivedAt !== null,
      },
      skills: row.skills.map(({ skill }) => skill.name),
      outcome: row.outcome,
      evidence: row.evidence,
      lastActivityOn: latest(
        row.items.map(({ entry }) => toCalendarDate(entry.entryDate)),
      ),
      entryCount: row.items.length,
    }));
  }
}
