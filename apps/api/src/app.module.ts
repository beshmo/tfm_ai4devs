import { Module } from "@nestjs/common";
import { HealthController } from "./interface/health/health.controller";

@Module({ controllers: [HealthController] })
export class AppModule {}
