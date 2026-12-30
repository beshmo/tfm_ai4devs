import {
  normalizeNewObjective,
  type NewObjectiveInput,
  type ObjectiveWithCounts,
} from "../../domain/objective/objective";
import type { ObjectiveRepository } from "../../domain/objective/objective-repository";

export interface CreateObjectiveCommand {
  userId: string;
  data: NewObjectiveInput;
}

export class CreateObjective {
  constructor(private readonly objectives: ObjectiveRepository) {}

  async execute({
    userId,
    data,
  }: CreateObjectiveCommand): Promise<ObjectiveWithCounts> {
    return this.objectives.create(userId, normalizeNewObjective(data));
  }
}
