import type {
  NewObjective,
  ObjectiveChanges,
  ObjectiveWithCounts,
} from "../../src/domain/objective/objective";
import type { ObjectiveRepository } from "../../src/domain/objective/objective-repository";

const noCounts = () => ({ tasks: 0, completed: 0, achievements: 0 });

/** Test double of the port: records the calls and keeps the rows in memory. */
export class InMemoryObjectiveRepository implements ObjectiveRepository {
  readonly created: { userId: string; data: NewObjective }[] = [];
  readonly updated: {
    userId: string;
    id: string;
    changes: ObjectiveChanges;
  }[] = [];
  readonly rows: (ObjectiveWithCounts & { userId: string })[] = [];

  async create(
    userId: string,
    data: NewObjective,
  ): Promise<ObjectiveWithCounts> {
    this.created.push({ userId, data });
    const id = `00000000-0000-4000-8000-${String(this.created.length).padStart(12, "0")}`;
    const objective = { id, ...data, archived: false, counts: noCounts() };
    this.rows.push({ ...objective, userId });
    return objective;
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
    const { title, description, measurement, archived, counts } = row;
    return { id, title, description, measurement, archived, counts };
  }
}
