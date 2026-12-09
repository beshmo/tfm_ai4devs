import {
  InMemoryLoginAttemptStore,
  MAX_TRACKED_KEYS,
} from "./in-memory-login-attempt-store";

const NOW = 1_000_000;
const locked = (until: number) => ({
  failures: 3,
  inFlight: 0,
  lockedUntil: until,
  lastFailureAt: NOW,
});
const failures = (count: number, lastFailureAt: number) => ({
  failures: count,
  inFlight: 0,
  lastFailureAt,
});

describe("InMemoryLoginAttemptStore", () => {
  it("stores, reads and deletes by key", () => {
    const store = new InMemoryLoginAttemptStore(5);

    expect(store.put("a", failures(1, NOW), NOW)).toEqual({ stored: true });
    expect(store.get("a")).toEqual(failures(1, NOW));
    store.delete("a");
    expect(store.get("a")).toBeUndefined();
  });

  it("defaults to 50,000 tracked keys", () => {
    expect(MAX_TRACKED_KEYS).toBe(50_000);
  });

  it("never holds more than the maximum", () => {
    const store = new InMemoryLoginAttemptStore(3);
    for (let i = 0; i < 10; i++) {
      store.put(`k${i}`, failures(1, NOW + i), NOW + i);
    }

    expect(store.size).toBeLessThanOrEqual(3);
  });

  it("drops entries whose lockout already ended first", () => {
    const store = new InMemoryLoginAttemptStore(2);
    store.put("ended", locked(NOW - 1), NOW);
    store.put("old-failure", failures(1, NOW - 5000), NOW);

    expect(store.put("new", failures(1, NOW), NOW)).toEqual({ stored: true });

    expect(store.get("ended")).toBeUndefined();
    expect(store.get("old-failure")).toBeDefined();
  });

  it("then evicts the entry without lockout with the oldest last failure", () => {
    const store = new InMemoryLoginAttemptStore(2);
    store.put("older", failures(1, NOW - 2000), NOW);
    store.put("newer", failures(2, NOW - 1000), NOW);

    store.put("new", failures(1, NOW), NOW);

    expect(store.get("older")).toBeUndefined();
    expect(store.get("newer")).toBeDefined();
    expect(store.get("new")).toBeDefined();
  });

  it("never evicts an active lockout, so flooding does not free demo", () => {
    const store = new InMemoryLoginAttemptStore(3);
    store.put("demo", locked(NOW + 900_000), NOW);
    for (let i = 0; i < 50; i++) {
      store.put(`flood${i}`, failures(1, NOW + i), NOW + i);
    }

    expect(store.get("demo")).toEqual(locked(NOW + 900_000));
  });

  it("never evicts an entry with attempts in flight", () => {
    const store = new InMemoryLoginAttemptStore(2);
    store.put("busy", { failures: 0, inFlight: 1 }, NOW);
    store.put("idle", failures(1, NOW), NOW);

    store.put("new", failures(1, NOW + 1), NOW + 1);

    expect(store.get("busy")).toBeDefined();
    expect(store.get("idle")).toBeUndefined();
  });

  it("rejects a new key when every entry has an active lockout", () => {
    const store = new InMemoryLoginAttemptStore(2);
    store.put("a", locked(NOW + 600_000), NOW);
    store.put("b", locked(NOW + 300_000), NOW);

    expect(store.put("new", failures(1, NOW), NOW)).toEqual({
      stored: false,
      retryAtMs: NOW + 300_000,
    });
    expect(store.get("new")).toBeUndefined();
    expect(store.size).toBe(2);
  });

  it("updates an existing key even when full", () => {
    const store = new InMemoryLoginAttemptStore(1);
    store.put("a", locked(NOW + 600_000), NOW);

    expect(store.put("a", locked(NOW + 900_000), NOW)).toEqual({
      stored: true,
    });
  });
});
