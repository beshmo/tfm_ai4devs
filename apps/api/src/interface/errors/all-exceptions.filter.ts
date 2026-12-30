import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";
import { ClientDateInvalidException } from "../client-date/client-date-invalid.exception";
import { mapApplicationError } from "./application-error-http";
import type { ErrorCode, ErrorResponse } from "./error-response";
import { ValidationFailedException } from "./validation-failed.exception";

const CODE_BY_STATUS: Record<number, ErrorCode> = {
  400: "VALIDATION_FAILED",
  401: "UNAUTHENTICATED",
  404: "NOT_FOUND",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA_TYPE",
  429: "RATE_LIMITED",
};

/** Errors raised by body-parser before the request reaches a controller. */
function bodyParserError(
  exception: unknown,
): { status: number; code: ErrorCode; message: string } | undefined {
  const type = (exception as { type?: unknown } | null)?.type;
  if (type === "entity.too.large") {
    return {
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
      message: "Request body is too large",
    };
  }
  if (type === "entity.parse.failed") {
    return {
      status: 400,
      code: "VALIDATION_FAILED",
      message: "Request body is not valid JSON",
    };
  }
  return undefined;
}

const INTERNAL_ERROR_MESSAGE = "Internal server error";

const STACK_FRAME = /^\s+at /;

/**
 * What to log for an unexpected error. A database error message can quote the
 * rejected row or the values sent (OWASP A09), so of a Prisma error, recognised by
 * name, only the name, the code and the stack positions are logged.
 */
function describeForLog(exception: unknown): string {
  if (!(exception instanceof Error)) return String(exception);
  if (!exception.name.startsWith("PrismaClient")) {
    return exception.stack ?? exception.message;
  }
  const { code, errorCode } = exception as {
    code?: unknown;
    errorCode?: unknown;
  };
  const stack = exception.stack ?? "";
  const messageAt = stack.indexOf(exception.message);
  // Positions come after the message. If it cannot be located, log none: a line of
  // the message could look like one.
  const frames =
    messageAt < 0
      ? []
      : stack
          .slice(messageAt + exception.message.length)
          .split("\n")
          .filter((line) => STACK_FRAME.test(line));
  return [
    [exception.name, code ?? errorCode].filter(Boolean).join(" "),
    ...frames,
  ].join("\n");
}

/**
 * Turns every error into the `Error` schema of docs/api/openapi.yaml.
 * Unexpected errors are logged on the server and never echoed to the client (OWASP A05).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    const mapped = mapApplicationError(exception);
    if (mapped) {
      response
        .set(mapped.headers ?? {})
        .status(mapped.status)
        .json(mapped.body);
      return;
    }

    // A 400 with its own code, not `VALIDATION_FAILED`.
    if (exception instanceof ClientDateInvalidException) {
      const body: ErrorResponse = {
        code: "CLIENT_DATE_INVALID",
        message: exception.message,
      };
      response.status(400).json(body);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = CODE_BY_STATUS[status];
      if (code) {
        const body: ErrorResponse = { code, message: exception.message };
        if (exception instanceof ValidationFailedException) {
          body.details = exception.details;
        }
        response.status(status).json(body);
        return;
      }
    }

    const parsed = bodyParserError(exception);
    if (parsed) {
      const body: ErrorResponse = {
        code: parsed.code,
        message: parsed.message,
      };
      response.status(parsed.status).json(body);
      return;
    }

    this.logger.error(describeForLog(exception));
    const body: ErrorResponse = {
      code: "INTERNAL_ERROR",
      message: INTERNAL_ERROR_MESSAGE,
    };
    response.status(500).json(body);
  }
}
