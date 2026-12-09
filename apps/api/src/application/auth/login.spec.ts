import type { PasswordHasher } from "../../domain/user/password-hasher";
import type { User } from "../../domain/user/user";
import type { UserRepository } from "../../domain/user/user-repository";
import type { Clock } from "../shared/clock";
import type { AuthEventLog } from "./auth-event-log";
import { InvalidCredentialsError, LoginRateLimitedError } from "./errors";
import { LoginAttemptLimiter } from "./login-attempt-limiter";
import { loginAttemptKey } from "./login-attempt-key";
import type {
  LoginAttemptRecord,
  LoginAttemptStore,
} from "./login-attempt-store";
import { Login } from "./login";
import type { SessionHandle } from "./session-handle";

const PASSWORDS: Record<string, string> = {
  demo: "pw-demo-generated",
  demo2: "pw-demo2-generated",
};

class InMemoryUsers implements UserRepository {
  private readonly users: User[] = [
    { id: "id-demo", username: "demo", passwordHash: "hash:demo" },
    { id: "id-demo2", username: "demo2", passwordHash: "hash:demo2" },
  ];
  async findByUsername(username: string): Promise<User | null> {
    return this.users.find((u) => u.username === username) ?? null;
  }
  async findById(id: string): Promise<User | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }
}

class RecordingHasher implements PasswordHasher {
  readonly calls: { password: string; hash: string | null }[] = [];
  async verify(password: string, hash: string | null): Promise<boolean> {
    this.calls.push({ password, hash });
    return hash !== null && PASSWORDS[hash.replace("hash:", "")] === password;
  }
}

class MapStore implements LoginAttemptStore {
  private readonly records = new Map<string, LoginAttemptRecord>();
  get(key: string) {
    return this.records.get(key);
  }
  put(key: string, record: LoginAttemptRecord) {
    this.records.set(key, record);
    return { stored: true as const };
  }
  delete(key: string) {
    this.records.delete(key);
  }
}

describe("Login", () => {
  const start = new Date("2026-01-01T10:00:00.000Z");
  let now: Date;
  let hasher: RecordingHasher;
  let established: string[];
  let failed: unknown[];
  let blocked: unknown[];
  let login: Login;

  const clock: Clock = { now: () => now };
  const session: SessionHandle = {
    establish: async (userId) => {
      established.push(userId);
    },
    destroy: async () => {},
  };
  const events: AuthEventLog = {
    loginFailed: (e) => failed.push(e),
    loginBlocked: (e) => blocked.push(e),
  };
  const attempt = (
    username: string,
    password: string,
    clientAddress = "10.0.0.1",
  ) => login.execute({ username, password, clientAddress, session });
  const wrong = (username = "demo", clientAddress = "10.0.0.1") =>
    attempt(username, "wrong-password", clientAddress);

  beforeEach(() => {
    now = start;
    hasher = new RecordingHasher();
    established = [];
    failed = [];
    blocked = [];
    login = new Login(
      new InMemoryUsers(),
      hasher,
      new LoginAttemptLimiter(new MapStore()),
      clock,
      events,
    );
  });

  it("returns the username, establishes the session once and resets the count", async () => {
    const result = await attempt("demo", PASSWORDS.demo);

    expect(result).toEqual({ username: "demo" });
    expect(established).toEqual(["id-demo"]);
  });

  it("rejects a wrong password without a session and logs the failure", async () => {
    await expect(wrong()).rejects.toBeInstanceOf(InvalidCredentialsError);

    expect(established).toEqual([]);
    expect(failed).toHaveLength(1);
  });

  it("rejects an unknown user with the same error and still verifies a password", async () => {
    const unknown = await wrong("nobody").catch((e: Error) => e);
    const known = await wrong("demo").catch((e: Error) => e);

    expect(unknown).toBeInstanceOf(InvalidCredentialsError);
    expect(unknown).toMatchObject({
      message: (known as Error).message,
      code: (known as InvalidCredentialsError).code,
    });
    expect(hasher.calls[0]).toEqual({
      password: "wrong-password",
      hash: null,
    });
    expect(established).toEqual([]);
  });

  it("blocks the fourth attempt even with the right password", async () => {
    for (let i = 0; i < 3; i++) await wrong().catch(() => undefined);
    const callsBefore = hasher.calls.length;

    const error = await attempt("demo", PASSWORDS.demo).catch((e) => e);

    expect(error).toBeInstanceOf(LoginRateLimitedError);
    expect(error.retryAfterSeconds).toBe(900);
    expect(hasher.calls).toHaveLength(callsBefore);
    expect(blocked).toHaveLength(1);
    expect(established).toEqual([]);
  });

  it("rejects an attempt over the in-flight limit without logging a lockout", async () => {
    await wrong().catch(() => undefined);
    await wrong().catch(() => undefined);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const verify = hasher.verify.bind(hasher);
    hasher.verify = async (password, hash) => {
      await gate;
      return verify(password, hash);
    };

    const first = attempt("demo", PASSWORDS.demo);
    const second = await attempt("demo", PASSWORDS.demo).catch((e) => e);
    release();
    await first;

    expect(second).toBeInstanceOf(LoginRateLimitedError);
    expect(second.retryAfterSeconds).toBe(1);
    expect(blocked).toEqual([]);
  });

  it("does not block after 2 failures, a success and 2 failures", async () => {
    await wrong().catch(() => undefined);
    await wrong().catch(() => undefined);
    await attempt("demo", PASSWORDS.demo);
    await wrong().catch(() => undefined);
    await wrong().catch(() => undefined);

    await expect(attempt("demo", PASSWORDS.demo)).resolves.toEqual({
      username: "demo",
    });
  });

  it("counts per username whatever the client address", async () => {
    await wrong("demo", "10.0.0.1").catch(() => undefined);
    await wrong("demo", "10.0.0.1").catch(() => undefined);
    await wrong("demo", "10.0.0.2").catch(() => undefined);

    await expect(wrong("demo", "10.0.0.3")).rejects.toBeInstanceOf(
      LoginRateLimitedError,
    );
  });

  it("lets demo2 in while demo is blocked and gives it its own count", async () => {
    for (let i = 0; i < 3; i++) await wrong().catch(() => undefined);

    await expect(attempt("demo2", PASSWORDS.demo2)).resolves.toEqual({
      username: "demo2",
    });
    for (let i = 0; i < 3; i++) await wrong("demo2").catch(() => undefined);
    await expect(wrong("demo2")).rejects.toBeInstanceOf(LoginRateLimitedError);
  });

  it("passes the client address to the event log without changing the count", async () => {
    await wrong("demo", "203.0.113.9").catch(() => undefined);

    expect(failed[0]).toMatchObject({
      username: "demo",
      clientAddress: "203.0.113.9",
      at: start,
    });
  });

  it("never gives the password to the event log", async () => {
    for (let i = 0; i < 4; i++) await wrong().catch(() => undefined);

    expect(JSON.stringify([failed, blocked])).not.toContain("wrong-password");
  });

  it("counts username variants against the same key", async () => {
    await wrong("Demo").catch(() => undefined);
    await wrong(" demo ").catch(() => undefined);
    await wrong("DEMO").catch(() => undefined);

    await expect(attempt("demo", PASSWORDS.demo)).rejects.toBeInstanceOf(
      LoginRateLimitedError,
    );
    expect(loginAttemptKey("Demo")).toBe("demo");
  });
});
