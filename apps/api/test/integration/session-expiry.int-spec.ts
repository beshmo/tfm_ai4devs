/**
 * Idle expiry over the real `connect-pg-simple` store and PostgreSQL.
 *
 * Faking only `Date` is enough: `express-session` computes `cookie.expires` from
 * `Date.now()`, and `connect-pg-simple` stores `expire = to_timestamp(<seconds
 * computed in Node>)` and reads with `expire >= to_timestamp(<Date.now() in
 * seconds>)`. It passes Node's instant as a parameter and never uses `NOW()`, so
 * PostgreSQL needs no fake clock. If a future version starts using the database
 * clock, the fake `START` (earlier than the real clock) would make every session
 * look already expired to PostgreSQL, so the renewal cases that expect `200`
 * fail, flagging the change instead of hiding it. Timers stay real so supertest,
 * `pg` and Prisma keep working.
 */
import { INestApplication } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { SEED_USERS, runSeed } from "../../prisma/seed";
import { SESSION_IDLE_TIMEOUT_MS } from "../../src/interface/session/configure-session";
import { resetDatabase } from "./database";
import {
  createIntegrationApp,
  type IntegrationApp,
} from "./support/integration-app";
import { seedPasswordsFrom } from "./support/seed-passwords";

const MINUTE = 60_000;
const SECOND = 1_000;
const START = Date.parse("2026-01-01T10:00:00.000Z");
const IDLE = SESSION_IDLE_TIMEOUT_MS;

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

interface SessionRow {
  expire: Date;
}

describe("session idle expiry (PostgreSQL store)", () => {
  const passwords = seedPasswordsFrom(process.env);
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  let integration: IntegrationApp;
  let app: INestApplication;
  let now: number;

  beforeAll(async () => {
    integration = await createIntegrationApp();
    app = integration.app;
  });
  beforeEach(async () => {
    await resetDatabase();
    await runSeed(prisma, passwords);
    now = START;
    jest.useFakeTimers({ now, doNotFake: [...FAKED_ONLY_DATE] });
  });
  afterEach(() => {
    jest.useRealTimers();
  });
  afterAll(async () => {
    await integration.close();
    await prisma.$disconnect();
  });

  const advance = (ms: number) => {
    now += ms;
    jest.setSystemTime(now);
  };
  const loginCookie = async (): Promise<string> => {
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ username: "demo", password: passwords.demoPassword });
    expect(res.status).toBe(200);
    return (res.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
  };
  // The cookie is always sent by hand, ignoring its `Expires`: the server decides.
  const me = (cookie: string) =>
    request(app.getHttpServer()).get("/api/auth/me").set("Cookie", cookie);
  const storedExpiry = async (): Promise<number> => {
    const rows = await prisma.$queryRaw<
      SessionRow[]
    >`SELECT expire FROM session WHERE sess ->> 'userId' = ${SEED_USERS.demo.id}`;
    expect(rows).toHaveLength(1);
    return rows[0].expire.getTime();
  };

  it("keeps the session and moves expire to the request time plus 30 minutes", async () => {
    const cookie = await loginCookie();
    expect(Math.abs((await storedExpiry()) - (now + IDLE))).toBeLessThanOrEqual(
      SECOND,
    );

    advance(IDLE - MINUTE);
    expect((await me(cookie)).status).toBe(200);
    expect(Math.abs((await storedExpiry()) - (now + IDLE))).toBeLessThanOrEqual(
      SECOND,
    );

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

  it("counts the idle period from the last request, not from the login", async () => {
    const cookie = await loginCookie();
    advance(IDLE - MINUTE);
    expect((await me(cookie)).status).toBe(200);

    advance(IDLE + SECOND);
    const res = await me(cookie);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });
});
