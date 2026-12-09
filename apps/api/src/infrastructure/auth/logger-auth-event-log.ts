import type {
  AuthEventLog,
  LoginBlockedEvent,
  LoginFailedEvent,
} from "../../application/auth/auth-event-log";

const MAX_USERNAME_LENGTH = 60;
function isControl(code: number): boolean {
  return (
    code <= 0x1f ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x2028 ||
    code === 0x2029
  );
}

/** Cuts, replaces control characters and quotes the value so it cannot forge fields or lines. */
function sanitize(value: string, maxLength: number): string {
  const cleaned = Array.from(value.slice(0, maxLength), (char) =>
    isControl(char.charCodeAt(0)) ? "_" : char,
  ).join("");
  return JSON.stringify(cleaned);
}

/** One line per event on the Nest `Logger`. Never receives passwords, hashes or session ids. */
export class LoggerAuthEventLog implements AuthEventLog {
  constructor(private readonly logger: { warn(message: string): void }) {}

  loginFailed(event: LoginFailedEvent): void {
    this.logger.warn(this.line("auth.login.failed", event));
  }

  loginBlocked(event: LoginBlockedEvent): void {
    this.logger.warn(
      `${this.line("auth.login.blocked", event)} retryAfterSeconds=${event.retryAfterSeconds}`,
    );
  }

  private line(name: string, event: LoginFailedEvent): string {
    return (
      `event=${name} at=${event.at.toISOString()} ` +
      `username=${sanitize(event.username, MAX_USERNAME_LENGTH)} ` +
      `clientAddress=${sanitize(event.clientAddress, 64)}`
    );
  }
}
