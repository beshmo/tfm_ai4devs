import { Module } from "@nestjs/common";
import { APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { AuthModule } from "./interface/auth/auth.module";
import { ClientDateInterceptor } from "./interface/client-date/client-date.interceptor";
import { ClockModule } from "./interface/clock/clock.module";
import { HealthController } from "./interface/health/health.controller";
import { ObjectivesModule } from "./interface/objectives/objectives.module";
import { PersistenceModule } from "./interface/persistence/persistence.module";
import { SessionGuard } from "./interface/session/session.guard";

@Module({
  imports: [PersistenceModule, ClockModule, AuthModule, ObjectivesModule],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_INTERCEPTOR, useClass: ClientDateInterceptor },
  ],
})
export class AppModule {}
