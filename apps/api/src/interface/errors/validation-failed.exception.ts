import { BadRequestException } from "@nestjs/common";
import type { ErrorDetail } from "./error-response";

/** 400 `VALIDATION_FAILED` with the offending fields (never their values). */
export class ValidationFailedException extends BadRequestException {
  constructor(readonly details: ErrorDetail[]) {
    super("Request validation failed");
  }
}
