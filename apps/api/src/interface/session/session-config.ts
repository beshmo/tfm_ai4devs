export const MIN_SESSION_SECRET_LENGTH = 32;

export interface SessionConfig {
  /** Signs the session cookie. */
  secret: string;
  /** Whether the cookie carries the `Secure` attribute. */
  secure: boolean;
}

/** Reads the session settings. Error messages name the variable, never its value. */
export function readSessionConfig(
  env: Record<string, string | undefined>,
): SessionConfig {
  const secret = env.SESSION_SECRET;
  if (!secret || secret.length < MIN_SESSION_SECRET_LENGTH) {
    throw new Error(
      `SESSION_SECRET must be set and at least ${MIN_SESSION_SECRET_LENGTH} characters long`,
    );
  }

  const secure = env.SESSION_COOKIE_SECURE;
  if (
    secure !== undefined &&
    secure !== "" &&
    secure !== "true" &&
    secure !== "false"
  ) {
    throw new Error('SESSION_COOKIE_SECURE must be empty, "true" or "false"');
  }

  // Secure unless explicitly switched off (only docker compose does, for local HTTP).
  return { secret, secure: secure !== "false" };
}
