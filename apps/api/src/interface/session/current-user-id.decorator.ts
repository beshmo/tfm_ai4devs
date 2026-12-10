import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import { UnauthenticatedError } from "../../application/auth/errors";
import "./session-data";

/** Exported for unit tests. Reads the user id from the session and nowhere else. */
export function currentUserIdFactory(
  _data: unknown,
  context: ExecutionContext,
): string {
  const request = context.switchToHttp().getRequest<Request>();
  const userId = request.session?.userId;
  if (!userId) throw new UnauthenticatedError();
  return userId;
}

/**
 * The only way for a controller to learn who is calling: never from the path,
 * query, body or headers (OWASP A01).
 */
export const CurrentUserId = createParamDecorator(currentUserIdFactory);
