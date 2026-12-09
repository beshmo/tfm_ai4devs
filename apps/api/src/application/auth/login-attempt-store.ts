/** Failed-attempt state of one key. Instants are epoch milliseconds. */
export interface LoginAttemptRecord {
  /** Consecutive failures already recorded. */
  failures: number;
  /** Attempts admitted but not yet resolved. */
  inFlight: number;
  /** End of the active lockout, if any. */
  lockedUntil?: number;
  /** Instant of the latest failure, if any. */
  lastFailureAt?: number;
}

export type StorePutResult =
  | { stored: true }
  /** A new key could not be admitted; `retryAtMs` is when the nearest active lockout ends. */
  | { stored: false; retryAtMs: number };

/** Synchronous on purpose: the limiter must not await between check and record. */
export interface LoginAttemptStore {
  get(key: string): LoginAttemptRecord | undefined;
  put(key: string, record: LoginAttemptRecord, nowMs: number): StorePutResult;
  delete(key: string): void;
}
