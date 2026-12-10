import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { UnauthenticatedError } from "../../application/auth/errors";
import { IS_PUBLIC } from "./public.decorator";
import "./session-data";

/**
 * Global guard (registered as `APP_GUARD`): every route needs a session with a
 * user unless it is marked `@Public()`. It runs before pipes, so a request
 * without session is answered `401` before its body is validated.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) return true;
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.session?.userId) throw new UnauthenticatedError();
    return true;
  }
}
