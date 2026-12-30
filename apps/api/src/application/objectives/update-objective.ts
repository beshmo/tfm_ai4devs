import {
  normalizeObjectiveChanges,
  type ObjectiveChangesInput,
  type ObjectiveWithCounts,
} from "../../domain/objective/objective";
import type { ObjectiveRepository } from "../../domain/objective/objective-repository";
import { ResourceNotFoundError } from "../shared/errors";

export interface UpdateObjectiveCommand {
  userId: string;
  objectiveId: string;
  changes: ObjectiveChangesInput;
}

export class UpdateObjective {
  constructor(private readonly objectives: ObjectiveRepository) {}

  async execute({
    userId,
    objectiveId,
    changes,
  }: UpdateObjectiveCommand): Promise<ObjectiveWithCounts> {
    const objective = await this.objectives.update(
      userId,
      objectiveId,
      normalizeObjectiveChanges(changes),
    );
    if (!objective) throw new ResourceNotFoundError();
    return objective;
  }
}
