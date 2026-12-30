import { randomBytes } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import * as argon2 from "argon2";
import request from "supertest";
import type { User } from "../src/domain/user/user";
import type { UserRepository } from "../src/domain/user/user-repository";
import {
  SESSION_CONFIG,
  USER_REPOSITORY,
} from "../src/interface/auth/auth.tokens";
import { SESSION_IDLE_TIMEOUT_MS } from "../src/interface/session/configure-session";
import { createTestApp } from "./helpers";

const MINUTE = 60_000;
const SECOND = 1_000;
const START = Date.parse("2026-01-01T10:00:00.000Z");

// Passwords are generated per run: no password literal lives in the repository.
const PASSWORD = randomBytes(18).toString("base64url");

class InMemoryUsers implements UserRepository {
  constructor(private readonly users: User[]) {}
  async findByUsername(username: string): Promise<User | null> {
    return this.users.find((u) => u.username === username) ?? null;
  }
  async findById(id: string): Promise<User | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }
}

/**
 * Only `Date` is faked: every timer stays real so supertest and the MemoryStore
 * (which uses `setImmediate`) keep working. `express-session` and the store read
 * the clock through `Date.now()`, so this moves the whole expiry chain.
 */
const FAKED_ONLY_DATE = [
  "hrtime",
  "nextTick",
  "performance",
  "queueMicrotask",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "requestIdleCallback",
  "cancelIdleCallback",
  "setImmediate",
  "clearImmediate",
  "setInterval",
  "clearInterval",
  "setTimeout",
  "clearTimeout",
] as const;

describe("session idle expiry (in-memory store)", () => {
  let app: INestApplication;
  let users: InMemoryUsers;
  let now: number;

  beforeAll(async () => {
    const passwordHash = await argon2.hash(PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 1024,
      timeCost: 1,
      parallelism: 1,
    });
    users = new InMemoryUsers([
      { id: "id-demo", username: "demo", passwordHash },
    ]);
  });
  beforeEach(async () => {
    now = START;
    jest.useFakeTimers({ now, doNotFake: [...FAKED_ONLY_DATE] });
    app = await createTestApp(
      new Map<unknown, unknown>([
        [USER_REPOSITORY, users],
        [
          SESSION_CONFIG,
          { secret: randomBytes(32).toString("base64url"), secure: false },
        ],
      ]),
    );
  });
  afterEach(async () => {
    await app.close();
    jest.useRealTimers();
  });

  const advance = (ms: number) => {
    now += ms;
    jest.setSystemTime(now);
  };
  const setCookies = (res: request.Response): string[] =>
    (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
  const sidCookie = (res: request.Response): string =>
    setCookies(res).find((c) => c.startsWith("sid=")) ?? "";
  const loginCookie = async (): Promise<string> => {
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ username: "demo", password: PASSWORD });
    expect(res.status).toBe(200);
    return sidCookie(res).split(";")[0];
  };
  // The cookie is always sent by hand, ignoring its `Expires`: the server decides.
  const me = (cookie: string) =>
    request(app.getHttpServer()).get("/api/auth/me").set("Cookie", cookie);

  const IDLE = SESSION_IDLE_TIMEOUT_MS;

  it("keeps the session alive when each request comes within 29 minutes of the previous one", async () => {
    const cookie = await loginCookie();

    advance(IDLE - MINUTE);
    expect((await me(cookie)).status).toBe(200);
    advance(IDLE - MINUTE);
    expect((await me(cookie)).status).toBe(200);
  });

  it("rejects the first request after 30 minutes and 1 second of inactivity", async () => {
    const cookie = await loginCookie();

    advance(IDLE + SECOND);
    const res = await me(cookie);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  it("does not revive an expired session", async () => {
    const cookie = await loginCookie();
    advance(IDLE + SECOND);
    expect((await me(cookie)).status).toBe(401);

    expect((await me(cookie)).status).toBe(401);
  });

  it("counts the idle period from the last request, not from the login", async () => {
    const cookie = await loginCookie();
    advance(IDLE - MINUTE);
    expect((await me(cookie)).status).toBe(200);

    advance(IDLE + SECOND);
    const res = await me(cookie);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  it("renews the cookie expiry to the request time plus 30 minutes on every response", async () => {
    const cookie = await loginCookie();

    advance(IDLE - MINUTE);
    const res = await me(cookie);

    expect(res.status).toBe(200);
    const header = sidCookie(res);
    const expires = Date.parse(/Expires=([^;]+)/.exec(header)?.[1] ?? "");
    expect(Math.abs(expires - (now + IDLE))).toBeLessThanOrEqual(SECOND);
  });

  it("does not set a new session cookie for an expired session", async () => {
    const cookie = await loginCookie();
    advance(IDLE + SECOND);

    const res = await me(cookie);

    expect(res.status).toBe(401);
    expect(setCookies(res).filter((c) => c.startsWith("sid="))).toEqual([]);
  });

  it.each<[string, Record<string, string>, string]>([
    [
      "a body in an unsupported content encoding",
      { "Content-Type": "application/json" },
      "{}",
    ],
    [
      "an empty form in an unsupported content encoding",
      {
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": "0",
      },
      "",
    ],
  ])("does not renew the session on %s", async (_case, headers, body) => {
    const cookie = await loginCookie();

    const req = request(app.getHttpServer())
      .post("/api/objectives")
      .set("Cookie", cookie)
      .set({ ...headers, "Content-Encoding": "foo" });
    const res = await (body ? req.send(body) : req);

    expect(res.status).toBe(415);
    expect(setCookies(res)).toEqual([]);
  });
});
