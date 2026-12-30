import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { CalendarDate } from "@diario/shared/kernel";
import type { ClientDateRequest } from "./client-date-request";

/** Exported for unit tests. */
export function clientDateFactory(
  _data: unknown,
  context: ExecutionContext,
): CalendarDate {
  const { clientDate } = context.switchToHttp().getRequest<ClientDateRequest>();
  if (!clientDate) {
    // A programming error (a read, or a route with @SkipClientDate()): 500.
    throw new Error("ClientDateInterceptor did not run for this route");
  }
  return clientDate;
}

/** The validated "today" of the browser (RNF-4), only on writes. */
export const ClientDate = createParamDecorator(clientDateFactory);
