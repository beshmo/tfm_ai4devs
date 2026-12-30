import { Module } from "@nestjs/common";
import { CreateObjective } from "../../application/objectives/create-objective";
import { UpdateObjective } from "../../application/objectives/update-objective";
import type { ObjectiveRepository } from "../../domain/objective/objective-repository";
import { OBJECTIVE_REPOSITORY } from "../persistence/persistence.tokens";
import { ObjectivesController } from "./objectives.controller";

@Module({
  controllers: [ObjectivesController],
  providers: [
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
