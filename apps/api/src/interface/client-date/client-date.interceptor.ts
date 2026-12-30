import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { CalendarDate } from "@diario/shared/kernel";
import type { Observable } from "rxjs";
import type { Clock } from "../../application/shared/clock";
import { CLOCK } from "../clock/clock.tokens";
import { ClientDateInvalidException } from "./client-date-invalid.exception";
import type { ClientDateRequest } from "./client-date-request";
import { SKIP_CLIENT_DATE } from "./skip-client-date.decorator";

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const TOLERANCE_DAYS = 1;

function parse(header: string | string[] | undefined): CalendarDate {
  // Node joins a repeated header with commas, which is not a valid date either.
  if (typeof header !== "string") throw new ClientDateInvalidException();
  try {
    return CalendarDate.fromIso(header);
  } catch {
    throw new ClientDateInvalidException();
  }
}

/**
 * Global interceptor (registered as `APP_INTERCEPTOR`): every write needs an
 * `X-Client-Date` within one day of the server's UTC date (D-3) unless it is
 * marked `@SkipClientDate()`. It runs after the guards and before the pipes.
 */
@Injectable()
export class ClientDateInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<ClientDateRequest>();
    const skip = this.reflector.getAllAndOverride<boolean | undefined>(
      SKIP_CLIENT_DATE,
      [context.getHandler(), context.getClass()],
    );
    if (!skip && !READ_METHODS.has(request.method)) {
      const clientDate = parse(request.headers["x-client-date"]);
      const serverToday = CalendarDate.fromIso(
        this.clock.now().toISOString().slice(0, 10),
      );
      if (Math.abs(clientDate.daysSince(serverToday)) > TOLERANCE_DAYS) {
        throw new ClientDateInvalidException();
      }
      request.clientDate = clientDate;
    }
    return next.handle();
  }
}
