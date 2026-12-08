import type {
  LoginAttemptRecord,
  LoginAttemptStore,
} from "./login-attempt-store";

export const MAX_CONSECUTIVE_FAILURES = 3;
export const LOCKOUT_MS = 15 * 60 * 1000;

/**
 * `locked`: a real lockout (or a store that cannot take the key).
 * `in-flight`: failures plus concurrent attempts reach the limit, but no lockout
 * exists yet, so the caller can retry almost at once.
 */
export type LoginAttemptDecision =
  | { blocked: false }
  | {
      blocked: true;
      reason: "locked" | "in-flight";
      retryAfterSeconds: number;
    };

const IN_FLIGHT_RETRY_SECONDS = 1;

const seconds = (ms: number): number => Math.ceil(ms / 1000);

/**
 * Locks a key for 15 minutes after 3 consecutive failures. Failures do not expire;
 * only a successful login or the end of a lockout restarts the count.
 */
export class LoginAttemptLimiter {
  constructor(private readonly store: LoginAttemptStore) {}

  /** Admits the attempt (counting it as in flight) or reports the lockout. */
  check(key: string, now: Date): LoginAttemptDecision {
    const nowMs = now.getTime();
    let record = this.store.get(key);

    if (record?.lockedUntil !== undefined) {
      if (nowMs < record.lockedUntil) {
        return {
          blocked: true,
          reason: "locked",
          retryAfterSeconds: seconds(record.lockedUntil - nowMs),
        };
      }
      this.store.delete(key);
      record = undefined;
    }

    const failures = record?.failures ?? 0;
    const inFlight = record?.inFlight ?? 0;
    if (failures + inFlight >= MAX_CONSECUTIVE_FAILURES) {
      return {
        blocked: true,
        reason: "in-flight",
        retryAfterSeconds: IN_FLIGHT_RETRY_SECONDS,
      };
    }

    const result = this.store.put(
      key,
      { ...record, failures, inFlight: inFlight + 1 },
      nowMs,
    );
    if (!result.stored) {
      return {
        blocked: true,
        reason: "locked",
        retryAfterSeconds: seconds(Math.max(0, result.retryAtMs - nowMs)),
      };
    }
    return { blocked: false };
  }

  /** Resolves an admitted attempt as a failure; the third one starts the lockout. */
  recordFailure(key: string, now: Date): void {
    const nowMs = now.getTime();
    const record = this.store.get(key) ?? { failures: 0, inFlight: 1 };
    const failures = record.failures + 1;
    const next: LoginAttemptRecord = {
      failures,
      inFlight: Math.max(0, record.inFlight - 1),
      lastFailureAt: nowMs,
    };
    if (failures >= MAX_CONSECUTIVE_FAILURES) {
      next.lockedUntil = nowMs + LOCKOUT_MS;
    }
    this.store.put(key, next, nowMs);
  }

  /** Resolves an admitted attempt as a success: the count restarts. */
  reset(key: string): void {
    const record = this.store.get(key);
    const inFlight = Math.max(0, (record?.inFlight ?? 1) - 1);
    if (inFlight === 0) {
      this.store.delete(key);
      return;
    }
    this.store.put(key, { failures: 0, inFlight }, 0);
  }

  /** Gives back an admitted attempt that ended without a verdict (an internal error). */
  release(key: string): void {
    const record = this.store.get(key);
    if (!record) return;
    const inFlight = Math.max(0, record.inFlight - 1);
    if (inFlight === 0 && record.failures === 0) {
      this.store.delete(key);
      return;
    }
    this.store.put(key, { ...record, inFlight }, 0);
  }
}
