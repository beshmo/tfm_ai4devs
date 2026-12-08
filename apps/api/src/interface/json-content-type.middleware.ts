import { UnsupportedMediaTypeException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

function hasBody(req: Request): boolean {
  const length = Number(req.headers["content-length"] ?? 0);
  return length > 0 || req.headers["transfer-encoding"] !== undefined;
}

/** Requests that carry a body must declare `application/json` (CSRF mitigation, 415). */
export function requireJsonContentType(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (hasBody(req) && !req.is("application/json")) {
    next(new UnsupportedMediaTypeException());
    return;
  }
  next();
}
