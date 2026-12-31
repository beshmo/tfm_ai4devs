/** Rules of the objective form, without DOM. */
import {
  CreateObjectiveRequestSchema,
  type CreateObjectiveRequest,
  type Objective,
  type UpdateObjectiveRequest,
} from "@diario/shared/contracts";
import { ApiError } from "../../api";
import {
  messages as sharedMessages,
  saveFailedMessage,
} from "../../shared/messages";
import { messages } from "./messages";

/** In the order of the form. */
export const FIELD_NAMES = ["title", "description", "measurement"] as const;
export type FieldName = (typeof FIELD_NAMES)[number];
export type FormValues = Record<FieldName, string>;
export type FieldErrors = Partial<Record<FieldName, string>>;

function isFieldName(value: unknown): value is FieldName {
  return (FIELD_NAMES as readonly unknown[]).includes(value);
}

/** What a form starts with: empty, or a copy of the edited objective. */
export function formValues(objective?: Objective): FormValues {
  return {
    title: objective?.title ?? "",
    description: objective?.description ?? "",
    measurement: objective?.measurement ?? "",
  };
}

function problemMessage(field: FieldName, code: string): string {
  switch (code) {
    case "too_small":
      return messages.titleRequired;
    case "too_big":
      return messages.tooLong[field];
    case "invalid_format":
      return messages.unsupportedCharacters;
    default:
      return messages.invalidText;
  }
}

/** The body to send, or the first problem of each wrong field. */
export function validateObjective(
  values: FormValues,
):
  | { errors: FieldErrors; data: CreateObjectiveRequest }
  | { errors: FieldErrors; data?: undefined } {
  const parsed = CreateObjectiveRequestSchema.safeParse(values);
  if (parsed.success) {
    const { title, description, measurement } = parsed.data;
    return {
      errors: {},
      data: {
        title,
        description: description || null,
        measurement: measurement || null,
      },
    };
  }

  const errors: FieldErrors = {};
  for (const { path, code } of parsed.error.issues) {
    const field = path[0];
    if (isFieldName(field)) errors[field] ??= problemMessage(field, code);
  }
  return { errors };
}

/**
 * The fields that differ from what the form was opened with, so that a change made
 * elsewhere is not overwritten. Those of a failed attempt are sent again, because
 * it may have been stored (#52). `null` when there is nothing to send.
 */
export function changedFields(
  original: FormValues,
  data: CreateObjectiveRequest,
  alwaysSend: ReadonlySet<FieldName>,
): UpdateObjectiveRequest | null {
  const changed = FIELD_NAMES.filter(
    (field) =>
      alwaysSend.has(field) ||
      (data[field] ?? null) !== (original[field].trim() || null),
  );
  if (changed.length === 0) return null;
  return Object.fromEntries(changed.map((field) => [field, data[field]]));
}

/** `details` of the API is not typed: only the fields of this form are taken. */
function rejectedFields(details: unknown): FieldErrors {
  const errors: FieldErrors = {};
  if (!Array.isArray(details)) return errors;
  for (const detail of details as unknown[]) {
    const path = (detail as { path?: unknown } | null)?.path;
    if (isFieldName(path)) errors[path] = messages.invalidText;
  }
  return errors;
}

/** The message of a failed save and the fields to mark, never with API texts. */
export function describeSaveError(
  error: unknown,
  { editing }: { editing: boolean },
): { message: string; fields: FieldErrors } {
  let reason: string | undefined;
  let fields: FieldErrors = {};
  if (error instanceof ApiError) {
    if (error.code === "CLIENT_DATE_INVALID") {
      reason = sharedMessages.invalidClientDate;
    } else if (error.code === "VALIDATION_FAILED") {
      fields = rejectedFields(error.details);
      if (Object.keys(fields).length > 0) reason = messages.reviewFields;
    } else if (editing && error.status === 404 && error.code === "NOT_FOUND") {
      reason = messages.objectiveGone;
    }
  }
  return { message: saveFailedMessage(reason), fields };
}
