import { Body, Controller, Param, Patch, Post, Res } from "@nestjs/common";
import {
  CreateObjectiveRequestSchema,
  ObjectiveIdParamSchema,
  UpdateObjectiveRequestSchema,
  type CreateObjectiveRequest,
  type Objective,
  type ObjectiveIdParam,
  type UpdateObjectiveRequest,
} from "@diario/shared/contracts";
import type { Response } from "express";
import { CreateObjective } from "../../application/objectives/create-objective";
import { UpdateObjective } from "../../application/objectives/update-objective";
import { CurrentUserId } from "../session/current-user-id.decorator";
import { ZodValidationPipe } from "../validation/zod-validation.pipe";

// Both are writes: `X-Client-Date` is required, although no rule here uses "today".
@Controller("objectives")
export class ObjectivesController {
  constructor(
    private readonly createObjective: CreateObjective,
    private readonly updateObjective: UpdateObjective,
  ) {}

  @Post()
  async create(
    @CurrentUserId() userId: string,
    @Body(new ZodValidationPipe(CreateObjectiveRequestSchema))
    body: CreateObjectiveRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Objective> {
    const objective = await this.createObjective.execute({
      userId,
      data: body,
    });
    res.location(`/api/objectives/${objective.id}`);
    return objective;
  }

  @Patch(":id")
  update(
    @CurrentUserId() userId: string,
    @Param(new ZodValidationPipe(ObjectiveIdParamSchema))
    { id }: ObjectiveIdParam,
    @Body(new ZodValidationPipe(UpdateObjectiveRequestSchema))
    body: UpdateObjectiveRequest,
  ): Promise<Objective> {
    return this.updateObjective.execute({
      userId,
      objectiveId: id,
      changes: body,
    });
  }
}
