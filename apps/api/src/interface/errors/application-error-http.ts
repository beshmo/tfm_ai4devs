import {
  InvalidCredentialsError,
  LoginRateLimitedError,
  UnauthenticatedError,
} from "../../application/auth/errors";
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
  return undefined;
}
