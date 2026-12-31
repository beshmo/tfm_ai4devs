import type { ObjectiveWithCounts } from "../../domain/objective/objective";
import type { ObjectiveRepository } from "../../domain/objective/objective-repository";

export interface ListObjectivesQuery {
  userId: string;
}

export class ListObjectives {
  constructor(private readonly objectives: ObjectiveRepository) {}

  execute({ userId }: ListObjectivesQuery): Promise<ObjectiveWithCounts[]> {
    return this.objectives.list(userId);
  }
}
