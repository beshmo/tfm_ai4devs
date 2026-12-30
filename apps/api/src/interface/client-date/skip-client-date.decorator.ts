import { SetMetadata } from "@nestjs/common";

export const SKIP_CLIENT_DATE = "skipClientDate";

/** Exempts a route or controller from `X-Client-Date`. Only `/api/auth` uses it. */
export const SkipClientDate = (): MethodDecorator & ClassDecorator =>
  SetMetadata(SKIP_CLIENT_DATE, true);
