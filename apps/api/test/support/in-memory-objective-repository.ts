import type {
  NewObjective,
  Objective,
  ObjectiveChanges,
  ObjectiveWithCounts,
} from "../../src/domain/objective/objective";
import type { ObjectiveRepository } from "../../src/domain/objective/objective-repository";

/** The part of a task the counters are derived from. */
export interface LinkedTask {
  userId: string;
  objectiveId: string | null;
  status: "IN_PROGRESS" | "PAUSED" | "COMPLETED";
  isAchievement: boolean;
}

/** Test double of the port: records the calls and keeps the rows in memory. */
export class InMemoryObjectiveRepository implements ObjectiveRepository {
  readonly created: { userId: string; data: NewObjective }[] = [];
  readonly updated: {
    userId: string;
    id: string;
    changes: ObjectiveChanges;
  }[] = [];
  /** In creation order: the oldest first. */
  readonly rows: (Objective & { userId: string })[] = [];
  readonly tasks: LinkedTask[] = [];

  async list(userId: string): Promise<ObjectiveWithCounts[]> {
    return this.rows
      .filter((r) => r.userId === userId)
      .map((r) => this.withCounts(r));
  }

  async create(
    userId: string,
    data: NewObjective,
  ): Promise<ObjectiveWithCounts> {
    this.created.push({ userId, data });
    const id = `00000000-0000-4000-8000-${String(this.created.length).padStart(12, "0")}`;
    const row = { id, ...data, archived: false, userId };
    this.rows.push(row);
    return this.withCounts(row);
  }

  async update(
    userId: string,
    id: string,
    changes: ObjectiveChanges,
  ): Promise<ObjectiveWithCounts | null> {
    this.updated.push({ userId, id, changes });
    const row = this.rows.find((r) => r.id === id && r.userId === userId);
    if (!row) return null;
    Object.assign(row, changes);
    return this.withCounts(row);
  }

  private withCounts({
    userId,
    ...objective
  }: Objective & { userId: string }): ObjectiveWithCounts {
    const linked = this.tasks.filter(
      (t) => t.userId === userId && t.objectiveId === objective.id,
    );
    return {
      ...objective,
      counts: {
        tasks: linked.length,
        completed: linked.filter((t) => t.status === "COMPLETED").length,
        achievements: linked.filter((t) => t.isAchievement).length,
      },
    };
  }
}
