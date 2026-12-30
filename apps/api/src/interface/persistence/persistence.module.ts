import { Global, Module } from "@nestjs/common";
import { PrismaObjectiveRepository } from "../../infrastructure/persistence/prisma-objective.repository";
import { PrismaService } from "../../infrastructure/persistence/prisma.service";
import { OBJECTIVE_REPOSITORY } from "./persistence.tokens";

/** One Prisma client, and so one connection pool, for every module (architecture §5.2). */
@Global()
@Module({
  providers: [
    { provide: PrismaService, useFactory: () => new PrismaService() },
    {
      provide: OBJECTIVE_REPOSITORY,
      useFactory: (prisma: PrismaService) =>
        new PrismaObjectiveRepository(prisma),
      inject: [PrismaService],
    },
  ],
  exports: [PrismaService, OBJECTIVE_REPOSITORY],
})
export class PersistenceModule {}
