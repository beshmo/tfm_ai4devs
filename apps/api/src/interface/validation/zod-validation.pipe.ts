import { PipeTransform } from "@nestjs/common";
import type { ZodType } from "zod";
import type { ErrorDetail } from "../errors/error-response";
import { ValidationFailedException } from "../errors/validation-failed.exception";

/** Validates a body with a zod schema; the error lists fields and rules, not received values. */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;

    const details: ErrorDetail[] = result.error.issues.flatMap((issue) =>
      issue.code === "unrecognized_keys"
        ? issue.keys.map((key) => ({
            path: key,
            message: "Unrecognized property",
          }))
        : [{ path: issue.path.join("."), message: issue.message }],
    );
    throw new ValidationFailedException(details);
  }
}
