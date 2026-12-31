import { Module } from "@nestjs/common";
import { ListTasks } from "../../application/tasks/list-tasks";
import type { TaskRepository } from "../../domain/task/task-repository";
import { TASK_REPOSITORY } from "../persistence/persistence.tokens";
import { TasksController } from "./tasks.controller";

@Module({
  controllers: [TasksController],
  providers: [
    {
      provide: ListTasks,
      useFactory: (tasks: TaskRepository) => new ListTasks(tasks),
      inject: [TASK_REPOSITORY],
    },
  ],
})
export class TasksModule {}
