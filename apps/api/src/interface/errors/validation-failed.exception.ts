import { BadRequestException } from "@nestjs/common";
import type { ErrorDetail } from "./error-response";

const MAX_DETAILS = 20;
/** In Unicode code points, as OpenAPI's `maxLength` counts them. */
const MAX_PATH_LENGTH = 100;

/** Keeps the response from growing with the request (OWASP A04). */
function bounded(details: ErrorDetail[]): ErrorDetail[] {
  return details.slice(0, MAX_DETAILS).map((detail) => ({
    ...detail,
    path: Array.from(detail.path).slice(0, MAX_PATH_LENGTH).join(""),
  }));
}

/** 400 `VALIDATION_FAILED` with the offending fields (never their values). */
export class ValidationFailedException extends BadRequestException {
  readonly details: ErrorDetail[];

  constructor(details: ErrorDetail[]) {
    super("Request validation failed");
    this.details = bounded(details);
  }
}
