import type {
  NewObjective,
  ObjectiveChanges,
  ObjectiveCounts,
  ObjectiveWithCounts,
} from "../../domain/objective/objective";
import type { ObjectiveRepository } from "../../domain/objective/objective-repository";
import type { PrismaService } from "./prisma.service";

interface ObjectiveRow {
  id: string;
  title: string;
  description: string | null;
  measurement: string | null;
  archivedAt: Date | null;
}

const noCounts = (): ObjectiveCounts => ({
  tasks: 0,
  completed: 0,
  achievements: 0,
});

const toDomain = (
  row: ObjectiveRow,
  counts: ObjectiveCounts = noCounts(),
): ObjectiveWithCounts => ({
  id: row.id,
  title: row.title,
  description: row.description,
  measurement: row.measurement,
  archived: row.archivedAt !== null,
  counts,
});

export class PrismaObjectiveRepository implements ObjectiveRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<ObjectiveWithCounts[]> {
    const rows = await this.prisma.objective.findMany({
      where: { userId },
      // The id has no meaning: it only makes ties stable.
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const counts = await this.countsByObjective(userId, { not: null });
    return rows.map((row) => toDomain(row, counts.get(row.id)));
  }

  async create(
    userId: string,
    data: NewObjective,
  ): Promise<ObjectiveWithCounts> {
    const row = await this.prisma.objective.create({
      data: {
        userId,
        title: data.title,
        description: data.description,
        measurement: data.measurement,
      },
    });
    // A new objective has no tasks, and a failing query here would answer 500
    // after saving, so a retry would duplicate it.
    return toDomain(row);
  }

  async update(
    userId: string,
    id: string,
    changes: ObjectiveChanges,
  ): Promise<ObjectiveWithCounts | null> {
    // A single UPDATE filtered by owner: no previous read and no race. Prisma
    // skips the `undefined` fields and writes the `null` ones.
    const [row] = await this.prisma.objective.updateManyAndReturn({
      where: { id, userId },
      data: {
        title: changes.title,
        description: changes.description,
        measurement: changes.measurement,
      },
    });
    if (!row) return null;
    const counts = await this.countsByObjective(userId, row.id);
    return toDomain(row, counts.get(row.id));
  }

  /**
   * The counters over all the user's linked tasks, with no period filter (RF-29),
   * in a single query. An objective without tasks has no entry.
   */
  private async countsByObjective(
    userId: string,
    objectiveId: string | { not: null },
  ): Promise<Map<string | null, ObjectiveCounts>> {
    const groups = await this.prisma.task.groupBy({
      by: ["objectiveId", "status", "isAchievement"],
      where: { userId, objectiveId },
      _count: { _all: true },
    });
    const counts = new Map<string | null, ObjectiveCounts>();
    for (const group of groups) {
      const sum = counts.get(group.objectiveId) ?? noCounts();
      const size = group._count._all;
      sum.tasks += size;
      if (group.status === "COMPLETED") sum.completed += size;
      if (group.isAchievement) sum.achievements += size;
      counts.set(group.objectiveId, sum);
    }
    return counts;
  }
}
