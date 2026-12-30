import {
  BadRequestException,
  HttpException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

/** 400 for a body that is not JSON. The message never repeats the body. */
export class InvalidJsonBodyException extends BadRequestException {
  constructor() {
    super("Request body is not valid JSON");
  }
}

/** 400 for a body that cannot be read, such as a corrupt compressed one. */
export class UnreadableBodyException extends BadRequestException {
  constructor() {
    super("Request body could not be read");
  }
}

/**
 * Mounted right after the body parser. It replaces the parser errors caused by the
 * request, whose messages quote it, before Nest turns a parse error into a plain
 * `BadRequestException` and the filter takes the rest for server failures. Errors
 * of any other status are left to the filter.
 */
export function replaceJsonBodyError(
  error: unknown,
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  next(translate(error));
}

function translate(error: unknown): unknown {
  // The `415` of `requireJsonContentType` also comes through here. It goes first
  // because Nest exceptions have a `status` at run time too.
  if (error instanceof HttpException) return error;
  const { type, status } = (error ?? {}) as {
    type?: unknown;
    status?: unknown;
  };
  if (type === "entity.parse.failed") return new InvalidJsonBodyException();
  if (status === 415) return new UnsupportedMediaTypeException();
  // By status: decompression errors carry no `type`.
  if (status === 400) return new UnreadableBodyException();
  return error;
}
