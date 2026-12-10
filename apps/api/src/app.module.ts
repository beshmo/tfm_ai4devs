import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AuthModule } from "./interface/auth/auth.module";
import { HealthController } from "./interface/health/health.controller";
import { SessionGuard } from "./interface/session/session.guard";

@Module({
  imports: [AuthModule],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}
