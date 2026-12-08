export type ErrorCode =
  | "VALIDATION_FAILED"
  | "CLIENT_DATE_INVALID"
  | "UNAUTHENTICATED"
  | "INVALID_CREDENTIALS"
  | "NOT_FOUND"
  | "TASK_HAS_ENTRIES"
  | "OBJECTIVE_HAS_TASKS"
  | "TASK_CODE_CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "ENTRY_DATE_IN_FUTURE"
  | "DUPLICATE_TASK_IN_ENTRY"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export interface ErrorDetail {
  path: string;
  message: string;
}

/** Mirrors the `Error` schema of docs/api/openapi.yaml. */
export interface ErrorResponse {
  code: ErrorCode;
  message: string;
  details?: ErrorDetail[];
}
