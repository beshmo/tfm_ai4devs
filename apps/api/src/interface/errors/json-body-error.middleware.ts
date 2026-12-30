import { BadRequestException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

/** 400 for a body that is not JSON. The message never repeats the body. */
export class InvalidJsonBodyException extends BadRequestException {
  constructor() {
    super("Request body is not valid JSON");
  }
}

/**
 * Mounted right after the body parser. It replaces the parse error, whose message
 * quotes the body, before Nest turns it into a plain `BadRequestException`.
 */
export function replaceJsonBodyError(
  error: unknown,
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const type = (error as { type?: unknown } | null)?.type;
  next(type === "entity.parse.failed" ? new InvalidJsonBodyException() : error);
}
