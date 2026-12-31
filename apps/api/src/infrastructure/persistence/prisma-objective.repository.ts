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

export class PrismaObjectiveRepository implements ObjectiveRepository {
  constructor(private readonly prisma: PrismaService) {}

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
    return this.toDomain(userId, row);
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
    return row ? this.toDomain(userId, row) : null;
  }

  private async toDomain(
    userId: string,
    row: ObjectiveRow,
  ): Promise<ObjectiveWithCounts> {
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      measurement: row.measurement,
      archived: row.archivedAt !== null,
      counts: await this.countsFor(userId, row.id),
    };
  }

  /**
   * The only source of the counters, still hard-coded to zero. The `task` table
   * exists and the seed already links tasks, so zeros can be wrong until E5-1.3
   * (accepted gap). E5-1.3 MUST replace this with the real calculation over all
   * the tasks linked to the objective, filtered by user, both for the list and for
   * the answer of `PATCH`.
   */
  private async countsFor(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    userId: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    objectiveId: string,
  ): Promise<ObjectiveCounts> {
    return { tasks: 0, completed: 0, achievements: 0 };
  }
}
