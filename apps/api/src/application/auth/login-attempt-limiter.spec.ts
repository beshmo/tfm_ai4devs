import { LoginAttemptLimiter } from "./login-attempt-limiter";
import { loginAttemptKey } from "./login-attempt-key";
import type {
  LoginAttemptRecord,
  LoginAttemptStore,
  StorePutResult,
} from "./login-attempt-store";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

class MapStore implements LoginAttemptStore {
  readonly records = new Map<string, LoginAttemptRecord>();
  /** When set, new keys are rejected with this retry instant. */
  rejectNewKeysUntil: number | undefined;

  get(key: string): LoginAttemptRecord | undefined {
    return this.records.get(key);
  }

  put(key: string, record: LoginAttemptRecord): StorePutResult {
    if (!this.records.has(key) && this.rejectNewKeysUntil !== undefined) {
      return { stored: false, retryAtMs: this.rejectNewKeysUntil };
    }
    this.records.set(key, record);
    return { stored: true };
  }

  delete(key: string): void {
    this.records.delete(key);
  }
}

describe("LoginAttemptLimiter", () => {
  const start = new Date("2026-01-01T10:00:00.000Z");
  let store: MapStore;
  let limiter: LoginAttemptLimiter;
  const at = (offsetMs: number) => new Date(start.getTime() + offsetMs);

  /** A full attempt that fails: check, then recordFailure. */
  const fail = (key: string, now: Date) => {
    const decision = limiter.check(key, now);
    if (!decision.blocked) limiter.recordFailure(key, now);
    return decision;
  };

  beforeEach(() => {
    store = new MapStore();
    limiter = new LoginAttemptLimiter(store);
  });

  it("does not block after one or two failures", () => {
    expect(fail("demo", start).blocked).toBe(false);
    expect(fail("demo", start).blocked).toBe(false);
    expect(limiter.check("demo", start).blocked).toBe(false);
  });

  it("locks after the third failure with 900 seconds to wait", () => {
    fail("demo", start);
    fail("demo", start);
    expect(fail("demo", start).blocked).toBe(false);

    expect(limiter.check("demo", start)).toEqual({
      blocked: true,
      reason: "locked",
      retryAfterSeconds: 900,
    });
  });

  it("counts the wait down and rounds up", () => {
    for (let i = 0; i < 3; i++) fail("demo", start);

    expect(limiter.check("demo", at(5 * MINUTE))).toEqual({
      blocked: true,
      reason: "locked",
      retryAfterSeconds: 600,
    });
    expect(limiter.check("demo", at(5 * MINUTE + 1))).toEqual({
      blocked: true,
      reason: "locked",
      retryAfterSeconds: 600,
    });
  });

  it("does not extend the lockout with blocked attempts", () => {
    for (let i = 0; i < 3; i++) fail("demo", start);

    expect(fail("demo", at(10 * MINUTE)).blocked).toBe(true);
    expect(limiter.check("demo", at(14 * MINUTE))).toEqual({
      blocked: true,
      reason: "locked",
      retryAfterSeconds: 60,
    });
    expect(limiter.check("demo", at(15 * MINUTE)).blocked).toBe(false);
  });

  it("frees the key at exactly 15 minutes and restarts the count", () => {
    for (let i = 0; i < 3; i++) fail("demo", start);
    const later = at(15 * MINUTE);

    expect(fail("demo", later).blocked).toBe(false);
    expect(fail("demo", later).blocked).toBe(false);
    expect(fail("demo", later).blocked).toBe(false);
    expect(limiter.check("demo", later).blocked).toBe(true);
  });

  it("does not block after 2 failures, a reset and 2 more failures", () => {
    fail("demo", start);
    fail("demo", start);
    limiter.check("demo", start);
    limiter.reset("demo");
    fail("demo", start);
    fail("demo", start);

    expect(limiter.check("demo", start).blocked).toBe(false);
  });

  it("keeps keys independent", () => {
    for (let i = 0; i < 3; i++) fail("demo", start);

    expect(limiter.check("demo2", start).blocked).toBe(false);
  });

  it("blocks a fourth simultaneous attempt while three are in flight", () => {
    expect(limiter.check("demo", start).blocked).toBe(false);
    expect(limiter.check("demo", start).blocked).toBe(false);
    expect(limiter.check("demo", start).blocked).toBe(false);

    expect(limiter.check("demo", start).blocked).toBe(true);
  });

  it("rejects for 1 second, not as a lockout, when failures plus in-flight reach 3", () => {
    fail("demo", start);
    fail("demo", start);
    expect(limiter.check("demo", start).blocked).toBe(false);

    expect(limiter.check("demo", start)).toEqual({
      blocked: true,
      reason: "in-flight",
      retryAfterSeconds: 1,
    });
    expect(store.records.get("demo")?.lockedUntil).toBeUndefined();
  });

  it("frees an in-flight slot when an attempt is released", () => {
    for (let i = 0; i < 3; i++) limiter.check("demo", start);
    limiter.release("demo");

    expect(limiter.check("demo", start).blocked).toBe(false);
  });

  it("does not expire isolated failures", () => {
    fail("demo", start);
    fail("demo", start);
    const next = at(7 * DAY);

    expect(fail("demo", next).blocked).toBe(false);
    expect(limiter.check("demo", next).blocked).toBe(true);
  });

  it("fails closed when the store rejects a new key", () => {
    store.rejectNewKeysUntil = start.getTime() + 120_000;

    expect(limiter.check("new-user", start)).toEqual({
      blocked: true,
      reason: "locked",
      retryAfterSeconds: 120,
    });
    expect(store.records.has("new-user")).toBe(false);
  });

  describe("with loginAttemptKey", () => {
    it("shares the count between variants of the username", () => {
      for (let i = 0; i < 3; i++) fail(loginAttemptKey("demo"), start);

      expect(limiter.check(loginAttemptKey(" DEMO "), start).blocked).toBe(
        true,
      );
    });

    it("leaves other users free when one is blocked", () => {
      for (let i = 0; i < 3; i++) fail(loginAttemptKey("demo"), start);

      expect(limiter.check(loginAttemptKey("demo"), start).blocked).toBe(true);
      expect(limiter.check(loginAttemptKey("demo2"), start).blocked).toBe(
        false,
      );
      expect(store.records.get(loginAttemptKey("demo2"))?.failures).toBe(0);
    });
  });
});
