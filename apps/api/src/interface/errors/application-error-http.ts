import {
  InvalidCredentialsError,
  LoginRateLimitedError,
  UnauthenticatedError,
} from "../../application/auth/errors";
import { ResourceNotFoundError } from "../../application/shared/errors";
import { InvalidObjectiveError } from "../../domain/objective/objective";
import type { ErrorResponse } from "./error-response";

export interface HttpErrorMapping {
  status: number;
  body: ErrorResponse;
  headers?: Record<string, string>;
}

/** Translates application errors to HTTP; `undefined` for anything else. */
export function mapApplicationError(
  error: unknown,
): HttpErrorMapping | undefined {
  if (error instanceof InvalidCredentialsError) {
    return {
      status: 401,
      body: { code: "INVALID_CREDENTIALS", message: error.message },
    };
  }
  if (error instanceof UnauthenticatedError) {
    return {
      status: 401,
      body: { code: "UNAUTHENTICATED", message: error.message },
    };
  }
  if (error instanceof LoginRateLimitedError) {
    return {
      status: 429,
      body: { code: "RATE_LIMITED", message: error.message },
      headers: { "Retry-After": String(error.retryAfterSeconds) },
    };
  }
  if (error instanceof ResourceNotFoundError) {
    return {
      status: 404,
      body: { code: "NOT_FOUND", message: error.message },
    };
  }
  // The contract rejects these inputs first: the domain does not rely on it.
  if (error instanceof InvalidObjectiveError) {
    return {
      status: 400,
      body: {
        code: "VALIDATION_FAILED",
        message: "Request validation failed",
        details: [{ path: error.field, message: error.message }],
      },
    };
  }
  return undefined;
}
