import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC = "isPublic";

/**
 * Marks a route (or a whole controller) as reachable without a session.
 * Every other route is protected by `SessionGuard` by default. Only `login` and
 * `health` use it; `test/session-guard.e2e-spec.ts` fails if another one appears.
 */
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC, true);
