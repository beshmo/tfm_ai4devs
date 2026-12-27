import { LoginRequestSchema } from "@diario/shared/contracts";
import { ApiError } from "../../api";
import { messages } from "../messages";

function lockoutMessage(seconds: number | undefined): string {
  if (seconds === undefined) return messages.lockedUnknown;
  if (seconds < 60) return messages.lockedSeconds;
  return messages.lockedMinutes(Math.ceil(seconds / 60));
}

export function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return messages.invalidCredentials;
  }
  if (error instanceof ApiError && error.status === 429) {
    return lockoutMessage(error.retryAfterSeconds);
  }
  return messages.loginFailed;
}

export type LoginField = "username" | "password";
export type LoginFieldErrors = Partial<Record<LoginField, string>>;

const FIELD_MESSAGES = {
  username: {
    empty: messages.emptyUsername,
    invalid: messages.invalidUsername,
  },
  password: {
    empty: messages.emptyPassword,
    invalid: messages.invalidPassword,
  },
};

/** Same rules as the API: the schema of the login contract. */
export function validateLogin(
  values: Record<LoginField, string>,
): LoginFieldErrors {
  const errors: LoginFieldErrors = {};
  const result = LoginRequestSchema.safeParse(values);
  for (const issue of result.error?.issues ?? []) {
    const field = issue.path[0] as LoginField;
    errors[field] =
      FIELD_MESSAGES[field][values[field] === "" ? "empty" : "invalid"];
  }
  return errors;
}
