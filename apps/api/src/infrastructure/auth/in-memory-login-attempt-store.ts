import type {
  LoginAttemptRecord,
  LoginAttemptStore,
  StorePutResult,
} from "../../application/auth/login-attempt-store";

/** Upper bound of tracked usernames (about 10-15 MB with 60-character keys). */
export const MAX_TRACKED_KEYS = 50_000;

const RETRY_WHILE_IN_FLIGHT_MS = 1000;

/**
 * Bounded in-memory store. To make room it drops ended lockouts, then the idle entry
 * with the oldest failure. It never drops an active lockout or an entry with attempts
 * in flight: when nothing can go, it rejects the new key (fail closed).
 */
export class InMemoryLoginAttemptStore implements LoginAttemptStore {
  private readonly records = new Map<string, LoginAttemptRecord>();

  constructor(private readonly maxKeys: number = MAX_TRACKED_KEYS) {}

  get size(): number {
    return this.records.size;
  }

  get(key: string): LoginAttemptRecord | undefined {
    return this.records.get(key);
  }

  put(key: string, record: LoginAttemptRecord, nowMs: number): StorePutResult {
    if (!this.records.has(key) && this.records.size >= this.maxKeys) {
      this.dropEndedLockouts(nowMs);
      if (this.records.size >= this.maxKeys && !this.evictOldestIdle(nowMs)) {
        return { stored: false, retryAtMs: this.nearestLockoutEnd(nowMs) };
      }
    }
    this.records.set(key, record);
    return { stored: true };
  }

  delete(key: string): void {
    this.records.delete(key);
  }

  private dropEndedLockouts(nowMs: number): void {
    for (const [key, record] of this.records) {
      if (record.lockedUntil !== undefined && record.lockedUntil <= nowMs) {
        this.records.delete(key);
      }
    }
  }

  private isActive(record: LoginAttemptRecord, nowMs: number): boolean {
    return (
      record.inFlight > 0 ||
      (record.lockedUntil !== undefined && record.lockedUntil > nowMs)
    );
  }

  private evictOldestIdle(nowMs: number): boolean {
    let oldestKey: string | undefined;
    let oldestAt = Infinity;
    for (const [key, record] of this.records) {
      if (this.isActive(record, nowMs)) continue;
      const at = record.lastFailureAt ?? 0;
      if (at < oldestAt) {
        oldestAt = at;
        oldestKey = key;
      }
    }
    if (oldestKey === undefined) return false;
    this.records.delete(oldestKey);
    return true;
  }

  private nearestLockoutEnd(nowMs: number): number {
    let nearest = Infinity;
    for (const record of this.records.values()) {
      if (record.lockedUntil !== undefined && record.lockedUntil > nowMs) {
        nearest = Math.min(nearest, record.lockedUntil);
      }
    }
    return Number.isFinite(nearest)
      ? nearest
      : nowMs + RETRY_WHILE_IN_FLIGHT_MS;
  }
}
