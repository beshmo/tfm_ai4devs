import { Module } from "@nestjs/common";
import { CreateObjective } from "../../application/objectives/create-objective";
import { ListObjectives } from "../../application/objectives/list-objectives";
import { UpdateObjective } from "../../application/objectives/update-objective";
import type { ObjectiveRepository } from "../../domain/objective/objective-repository";
import { OBJECTIVE_REPOSITORY } from "../persistence/persistence.tokens";
import { ObjectivesController } from "./objectives.controller";

@Module({
  controllers: [ObjectivesController],
  providers: [
    {
      provide: ListObjectives,
      useFactory: (objectives: ObjectiveRepository) =>
        new ListObjectives(objectives),
      inject: [OBJECTIVE_REPOSITORY],
    },
    {
      provide: CreateObjective,
      useFactory: (objectives: ObjectiveRepository) =>
        new CreateObjective(objectives),
      inject: [OBJECTIVE_REPOSITORY],
    },
    {
      provide: UpdateObjective,
      useFactory: (objectives: ObjectiveRepository) =>
        new UpdateObjective(objectives),
      inject: [OBJECTIVE_REPOSITORY],
    },
  ],
})
export class ObjectivesModule {}
