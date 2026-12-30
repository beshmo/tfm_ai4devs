import { randomBytes } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import * as argon2 from "argon2";
import request from "supertest";
import { LoggerAuthEventLog } from "../src/infrastructure/auth/logger-auth-event-log";
import type { User } from "../src/domain/user/user";
import type { UserRepository } from "../src/domain/user/user-repository";
import {
  AUTH_EVENT_LOG,
  SESSION_CONFIG,
  USER_REPOSITORY,
} from "../src/interface/auth/auth.tokens";
import { CLOCK } from "../src/interface/clock/clock.tokens";
import { createTestApp } from "./helpers";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// Passwords are generated per run: no password literal lives in the repository.
const newPassword = () => randomBytes(18).toString("base64url");
const PASSWORDS = { demo: newPassword(), demo2: newPassword() };
// A login that would count as a failed attempt if it reached the controller.
const WRONG_LOGIN = JSON.stringify({
  username: "demo",
  password: newPassword(),
});

class InMemoryUsers implements UserRepository {
  constructor(private readonly users: User[]) {}
  /** Removes a user and returns a function that puts it back. */
  remove(id: string): () => void {
    const index = this.users.findIndex((u) => u.id === id);
    const [removed] = this.users.splice(index, 1);
    return () => void this.users.splice(index, 0, removed);
  }
  async findByUsername(username: string): Promise<User | null> {
    return this.users.find((u) => u.username === username) ?? null;
  }
  async findById(id: string): Promise<User | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }
}

describe("auth endpoints", () => {
  let users: InMemoryUsers;
  let app: INestApplication;
  let current: number;
  let events: { failed: unknown[]; blocked: unknown[] };

  const setUp = async (secure = false, eventLog?: unknown) => {
    current = Date.parse("2026-01-01T10:00:00.000Z");
    events = { failed: [], blocked: [] };
    app = await createTestApp(
      new Map<unknown, unknown>([
        [USER_REPOSITORY, users],
        [CLOCK, { now: () => new Date(current) }],
        [
          AUTH_EVENT_LOG,
          eventLog ?? {
            loginFailed: (e: unknown) => events.failed.push(e),
            loginBlocked: (e: unknown) => events.blocked.push(e),
          },
        ],
        [
          SESSION_CONFIG,
          { secret: randomBytes(32).toString("base64url"), secure },
        ],
      ]),
    );
  };

  beforeAll(async () => {
    // Cheap parameters keep the suite fast; verification reads them from the hash.
    const hash = (password: string) =>
      argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 1024,
        timeCost: 1,
        parallelism: 1,
      });
    users = new InMemoryUsers([
      {
        id: "id-demo",
        username: "demo",
        passwordHash: await hash(PASSWORDS.demo),
      },
      {
        id: "id-demo2",
        username: "demo2",
        passwordHash: await hash(PASSWORDS.demo2),
      },
    ]);
  });
  beforeEach(() => setUp());
  afterEach(() => app.close());

  const server = () => app.getHttpServer();
  const login = (
    body: unknown,
    headers: Record<string, string> = {},
    cookie?: string,
  ) => {
    let req = request(server()).post("/api/auth/login").set(headers);
    if (cookie) req = req.set("Cookie", cookie);
    return req.send(body as object);
  };
  const good = (username: "demo" | "demo2" = "demo") =>
    login({ username, password: PASSWORDS[username] });
  const bad = (username = "demo", headers: Record<string, string> = {}) =>
    login({ username, password: "wrong-password" }, headers);
  const me = (cookie?: string) => {
    const req = request(server()).get("/api/auth/me");
    return cookie ? req.set("Cookie", cookie) : req;
  };
  const setCookies = (res: request.Response): string[] =>
    (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
  const sidCookie = (res: request.Response): string =>
    setCookies(res).find((c) => c.startsWith("sid=")) ?? "";
  const cookieOf = (res: request.Response): string =>
    sidCookie(res).split(";")[0];

  it("logs in with valid credentials and sets a hardened cookie", async () => {
    const res = await good();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ username: "demo" });
    const cookie = sidCookie(res);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api/);
    expect(cookie).not.toMatch(/Secure/);
  });

  it("marks the cookie Secure when configured and the proxy says HTTPS", async () => {
    await app.close();
    await setUp(true);

    const res = await login(
      { username: "demo", password: PASSWORDS.demo },
      { "X-Forwarded-Proto": "https" },
    );

    expect(res.status).toBe(200);
    expect(sidCookie(res)).toMatch(/Secure/);
  });

  it("answers wrong password and unknown user identically, without a cookie", async () => {
    const wrong = await bad("demo");
    const unknown = await bad("nobody");

    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        code: "INVALID_CREDENTIALS",
        message: "Invalid username or password",
      });
      expect(setCookies(res)).toEqual([]);
    }
  });

  it.each([
    ["without password", { username: "demo" }],
    [
      "with an extra property",
      { username: "demo", password: "pw-9Zq", extra: 1 },
    ],
    [
      "with a 61-character username",
      { username: "u".repeat(61), password: "pw-9Zq" },
    ],
    ["with a NUL in the username", { username: "x\u0000", password: "y" }],
    [
      "with a lone surrogate in the username",
      { username: "\ud800abc", password: "y" },
    ],
    ["with a NUL in the password", { username: "demo", password: "p\u0000q" }],
  ])(
    "rejects a login body %s with 400 and does not count it",
    async (_, body) => {
      const res = await login(body);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_FAILED");
      expect(Array.isArray(res.body.details)).toBe(true);
      const echoed = JSON.stringify(res.body);
      const sent = body as { username?: string; password?: string };
      if (sent.username) expect(echoed).not.toContain(sent.username);
      if (sent.password) expect(echoed).not.toContain(sent.password);
      expect(events.failed).toEqual([]);

      for (let i = 0; i < 3; i++) await login(body);
      expect((await good()).status).toBe(200);
    },
  );

  it.each(['{"username": SECRETO}', "SECRETO", '{"password": "SECRETO'])(
    "answers a fixed message to the malformed login body %s",
    async (body) => {
      const res = await request(app.getHttpServer())
        .post("/api/auth/login")
        .set("Content-Type", "application/json")
        .send(body);

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        code: "VALIDATION_FAILED",
        message: "Request body is not valid JSON",
      });
      expect(events.failed).toEqual([]);
    },
  );

  it.each<[string, number, string, Record<string, string>, string]>([
    [
      "an unsupported charset",
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      { "Content-Type": "application/json; charset=iso-8859-1" },
      WRONG_LOGIN,
    ],
    [
      "an unsupported content encoding",
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      { "Content-Encoding": "foo" },
      WRONG_LOGIN,
    ],
    [
      "an unreadable gzip body",
      400,
      "VALIDATION_FAILED",
      { "Content-Encoding": "gzip" },
      "not gzip",
    ],
    [
      "a body over 100 kB",
      413,
      "PAYLOAD_TOO_LARGE",
      {},
      JSON.stringify({ username: "demo", password: "a".repeat(101 * 1024) }),
    ],
  ])(
    "rejects a login without session with %s and does not count it",
    async (_, status, code, headers, body) => {
      // Sends the bytes as they are: supertest would turn a Buffer into JSON.
      const send = () =>
        request(server())
          .post("/api/auth/login")
          .set("Content-Type", "application/json")
          .set(headers)
          .serialize((raw) => raw)
          .send(Buffer.from(body));

      const res = await send();

      expect(res.status).toBe(status);
      expect(res.body.code).toBe(code);
      for (let i = 0; i < 3; i++) await send();
      expect(events.failed).toEqual([]);
      expect(events.blocked).toEqual([]);
      expect((await good()).status).toBe(200);
    },
  );

  it("answers 415 to an empty form login without session with an unsupported charset", async () => {
    const res = await request(server())
      .post("/api/auth/login")
      .set("Content-Type", "application/x-www-form-urlencoded; charset=foo")
      .set("Content-Length", "0");

    expect(res.status).toBe(415);
    expect(res.body).toEqual({
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Unsupported Media Type",
    });
  });

  it.each<[string, string, (details: unknown[]) => void]>([
    [
      "9000 unknown properties",
      JSON.stringify(
        Object.fromEntries(
          Array.from({ length: 9000 }, (_, index) => [`p${index}`, 0]),
        ),
      ),
      (details) => expect(details).toHaveLength(20),
    ],
    [
      "an unknown property name of 90 kB",
      JSON.stringify({
        username: "demo",
        password: "x",
        ["a".repeat(90 * 1024)]: 0,
      }),
      (details) =>
        expect(details).toEqual([
          expect.objectContaining({ path: "a".repeat(100) }),
        ]),
    ],
  ])(
    "bounds the validation details of a login with %s",
    async (_case, body, expectDetails) => {
      expect(Buffer.byteLength(body)).toBeLessThan(100 * 1024);

      const res = await request(app.getHttpServer())
        .post("/api/auth/login")
        .set("Content-Type", "application/json")
        .send(body);

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_FAILED");
      expect(res.body.message).toBe("Request validation failed");
      expectDetails(res.body.details);
    },
  );

  it("does not echo the password in a validation error", async () => {
    const secret = newPassword();

    const res = await login({ username: "u".repeat(61), password: secret });

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain(secret);
  });

  it("points validation details at the missing field", async () => {
    const res = await login({ username: "demo" });

    expect(res.body.details).toEqual([
      expect.objectContaining({ path: "password" }),
    ]);
  });

  it("issues a new session id on a repeated login and invalidates the old one", async () => {
    const first = await good();
    const oldCookie = cookieOf(first);

    const second = await login(
      { username: "demo", password: PASSWORDS.demo },
      {},
      oldCookie,
    );

    expect(second.status).toBe(200);
    expect(cookieOf(second)).not.toBe(oldCookie);
    expect((await me(oldCookie)).status).toBe(401);
    expect((await me(cookieOf(second))).status).toBe(200);
  });

  it("returns the current user of each session", async () => {
    const demo = cookieOf(await good("demo"));
    const demo2 = cookieOf(await good("demo2"));

    expect((await me(demo)).body).toEqual({ username: "demo" });
    expect((await me(demo2)).body).toEqual({ username: "demo2" });
  });

  it("answers 401 UNAUTHENTICATED on me without a cookie or with a tampered one", async () => {
    const cookie = cookieOf(await good());
    const tampered = cookie.slice(0, -1) + (cookie.endsWith("A") ? "B" : "A");

    for (const res of [await me(), await me(tampered)]) {
      expect(res.status).toBe(401);
      expect(res.body.code).toBe("UNAUTHENTICATED");
    }
  });

  it("logs out with 204, expires the cookie and leaves me unauthenticated", async () => {
    const cookie = cookieOf(await good());

    const res = await request(server())
      .post("/api/auth/logout")
      .set("Cookie", cookie);

    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    const cleared = sidCookie(res);
    expect(cleared).toMatch(/^sid=;/);
    expect(cleared).toMatch(/Path=\/api/);
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await me(cookie)).status).toBe(401);
  });

  it("answers 401 on me and destroys the session when the user no longer exists", async () => {
    const cookie = cookieOf(await good());
    expect((await me(cookie)).status).toBe(200);
    const restore = users.remove("id-demo");

    let first: request.Response;
    let second: request.Response;
    try {
      first = await me(cookie);
      second = await me(cookie);
    } finally {
      restore();
    }

    expect(first.status).toBe(401);
    expect(first.body.code).toBe("UNAUTHENTICATED");
    expect(second.status).toBe(401);
    expect(second.body.code).toBe("UNAUTHENTICATED");
  });

  it("answers 401 UNAUTHENTICATED on logout without a session", async () => {
    const res = await request(server()).post("/api/auth/logout");

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  describe.each([
    ["an existing user", "demo"],
    ["an unknown user", "nobody"],
  ])("lockout for %s", (_, username) => {
    it("blocks the fourth attempt with Retry-After, even with the right password", async () => {
      for (let i = 0; i < 3; i++) {
        expect((await bad(username)).status).toBe(401);
      }

      const fourth = await login({
        username,
        password: PASSWORDS.demo,
      });

      expect(fourth.status).toBe(429);
      expect(fourth.body.code).toBe("RATE_LIMITED");
      expect(fourth.headers["retry-after"]).toBe("900");
      expect(setCookies(fourth)).toEqual([]);
    });

    it("counts the wait down and frees the user after 15 minutes", async () => {
      for (let i = 0; i < 3; i++) await bad(username);

      current += 5 * MINUTE;
      const later = await bad(username);
      expect(later.status).toBe(429);
      expect(later.headers["retry-after"]).toBe("600");

      current += 10 * MINUTE;
      const free = await bad(username);
      expect(free.status).toBe(401);
    });
  });

  it("answers a concurrent correct login with 200 or a 1-second 429, never a 900-second lockout", async () => {
    await bad();
    await bad();

    const results = await Promise.all([good(), good()]);

    expect(results.map((r) => r.status)).toContain(200);
    for (const res of results) {
      if (res.status === 429) {
        expect(res.body.code).toBe("RATE_LIMITED");
        expect(res.headers["retry-after"]).toBe("1");
      } else {
        expect(res.status).toBe(200);
      }
    }
    expect(events.blocked).toEqual([]);
  });

  it("lets the right password in after the lockout ends", async () => {
    for (let i = 0; i < 3; i++) await bad();
    current += 15 * MINUTE;

    expect((await good()).status).toBe(200);
  });

  it("does not block after 2 failures, a success and 2 failures", async () => {
    await bad();
    await bad();
    expect((await good()).status).toBe(200);
    await bad();
    await bad();

    expect((await good()).status).toBe(200);
  });

  it("shares the count of one user across client addresses", async () => {
    await bad("demo", { "X-Forwarded-For": "203.0.113.1" });
    await bad("demo", { "X-Forwarded-For": "203.0.113.1" });
    await bad("demo", { "X-Forwarded-For": "203.0.113.2" });

    const res = await bad("demo", { "X-Forwarded-For": "203.0.113.3" });

    expect(res.status).toBe(429);
    expect(res.headers["retry-after"]).toBe("900");
  });

  it("does not affect other users while one is blocked", async () => {
    for (let i = 0; i < 3; i++) await bad("demo");
    expect((await bad("demo")).status).toBe(429);

    expect((await good("demo2")).status).toBe(200);
    await bad("demo2");
    await bad("demo2");
    expect((await good("demo2")).status).toBe(200);
  });

  it("counts username variants against the same key", async () => {
    await login({ username: "Demo", password: "wrong-password" });
    await login({ username: " demo ", password: "wrong-password" });
    await login({ username: "DEMO", password: "wrong-password" });

    expect((await bad("demo")).status).toBe(429);
  });

  it("does not let isolated failures expire", async () => {
    await bad();
    await bad();
    current += 7 * DAY;
    await bad();

    expect((await bad()).status).toBe(429);
  });

  it("logs failures and lockouts without the password", async () => {
    const password = newPassword();
    for (let i = 0; i < 3; i++) {
      await login({ username: "demo", password });
    }
    await login({ username: "demo", password });

    expect(events.failed).toHaveLength(3);
    expect(events.blocked).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain(password);
  });

  it("keeps a username with U+2028 and U+2029 on a single log line", async () => {
    await app.close();
    const lines: string[] = [];
    await setUp(false, new LoggerAuthEventLog({ warn: (m) => lines.push(m) }));

    const res = await login({
      username: "evil\u2028event=forged\u2029x",
      password: "wrong-password",
    });

    expect(res.status).toBe(401);
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toMatch(/[\r\n\u2028\u2029]/);
    expect(lines[0]).toContain('username="evil_event=forged_x"');
  });
});
