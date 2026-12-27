import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { ApiError, login } from "../../api";
import { useApiClient } from "../api-context";
import { messages } from "../messages";
import {
  loginErrorMessage,
  validateLogin,
  type LoginField,
  type LoginFieldErrors,
} from "./login-errors";

export interface LoginPageProps {
  sessionExpired: boolean;
  onLoggedIn(): void;
}

export function LoginPage({ sessionExpired, onLoggedIn }: LoginPageProps) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const [values, setValues] = useState({ username: "", password: "" });
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  // The message above the form: it starts as the expiry notice, if any.
  const [error, setError] = useState<string | undefined>(
    sessionExpired ? messages.sessionExpired : undefined,
  );
  const [submitting, setSubmitting] = useState(false);
  // A ref, not the state: two submissions may happen before the next render.
  const inFlight = useRef(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;

    // Whatever is shown above the form belongs to an earlier attempt.
    setError(undefined);
    const errors = validateLogin(values);
    setFieldErrors(errors);
    if (errors.username) return usernameRef.current?.focus();
    if (errors.password) return passwordRef.current?.focus();

    inFlight.current = true;
    setSubmitting(true);
    try {
      await login(apiClient, values);
      // Every session starts without data.
      queryClient.clear();
      onLoggedIn();
    } catch (failure) {
      inFlight.current = false;
      setSubmitting(false);
      setError(loginErrorMessage(failure));
      if (failure instanceof ApiError && failure.status === 401) {
        setValues((previous) => ({ ...previous, password: "" }));
        passwordRef.current?.focus();
      }
    }
  }

  function fieldProps(field: LoginField) {
    const invalid = fieldErrors[field] !== undefined;
    return {
      id: field,
      name: field,
      value: values[field],
      onChange: (event: { target: { value: string } }) => {
        const { value } = event.target;
        setValues((previous) => ({ ...previous, [field]: value }));
      },
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? `${field}-error` : undefined,
    };
  }

  function fieldError(field: LoginField) {
    return (
      fieldErrors[field] && (
        // An alert, because focusing the field says nothing if it already had it.
        <p id={`${field}-error`} role="alert" className="field-error">
          {fieldErrors[field]}
        </p>
      )
    );
  }

  return (
    <main className="login">
      <h1>{messages.appTitle}</h1>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {/* noValidate: native messages follow the browser language, not ours. */}
      <form noValidate onSubmit={(event) => void handleSubmit(event)}>
        <label htmlFor="username">{messages.usernameLabel}</label>
        <input
          {...fieldProps("username")}
          ref={usernameRef}
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
        />
        {fieldError("username")}
        <label htmlFor="password">{messages.passwordLabel}</label>
        <input
          {...fieldProps("password")}
          ref={passwordRef}
          type="password"
          autoComplete="current-password"
        />
        {fieldError("password")}
        {/* aria-disabled instead of disabled, which would drop the focus. */}
        <button type="submit" aria-disabled={submitting || undefined}>
          {submitting ? messages.submitting : messages.submit}
        </button>
      </form>
    </main>
  );
}
