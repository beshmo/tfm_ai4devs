import { Global, Module } from "@nestjs/common";
import { SystemClock } from "../../infrastructure/clock/system-clock";
import { CLOCK } from "./clock.tokens";

@Global()
@Module({
  providers: [{ provide: CLOCK, useFactory: () => new SystemClock() }],
  exports: [CLOCK],
})
export class ClockModule {}
