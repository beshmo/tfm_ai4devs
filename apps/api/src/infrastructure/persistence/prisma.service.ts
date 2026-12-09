import { OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

/** Prisma client tied to the Nest lifecycle. */
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  /** Without an argument the connection comes from `DATABASE_URL`. */
  constructor(datasourceUrl?: string) {
    super(datasourceUrl ? { datasourceUrl } : undefined);
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
