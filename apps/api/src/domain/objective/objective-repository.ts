import type {
  NewObjective,
  ObjectiveChanges,
  ObjectiveWithCounts,
} from "./objective";

/** Every operation is scoped to the owner: there is no access by id alone (RF-3). */
export interface ObjectiveRepository {
  /** All the user's objectives, archived ones too, the oldest first. */
  list(userId: string): Promise<ObjectiveWithCounts[]>;
  create(userId: string, data: NewObjective): Promise<ObjectiveWithCounts>;
  /** `null` when the user has no objective with that id. */
  update(
    userId: string,
    id: string,
    changes: ObjectiveChanges,
  ): Promise<ObjectiveWithCounts | null>;
}
