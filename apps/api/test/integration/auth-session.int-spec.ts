import { randomBytes } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { SEED_USERS, runSeed } from "../../prisma/seed";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/interface/configure-app";
import { configureSession } from "../../src/interface/session/configure-session";
import { Test } from "@nestjs/testing";
import { NestExpressApplication } from "@nestjs/platform-express";
import { resetDatabase } from "./database";

// Passwords are generated per run: no password literal lives in the repository.
const newPassword = () => randomBytes(18).toString("base64url");

interface SessionRow {
  sid: string;
  sess: Record<string, unknown>;
  expire: Date;
}

describe("session over PostgreSQL", () => {
  const passwords = { demo: newPassword(), demo2: newPassword() };
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  let app: INestApplication;
  const previousEnv = { ...process.env };

  beforeAll(async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.SESSION_SECRET = randomBytes(32).toString("base64url");
    process.env.SESSION_COOKIE_SECURE = "false";
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    configureSession(app);
    await app.init();
  });
  beforeEach(async () => {
    await resetDatabase();
    await runSeed(prisma, {
      demoPassword: passwords.demo,
      demo2Password: passwords.demo2,
    });
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    process.env = previousEnv;
  });

  const login = (username: "demo" | "demo2", cookie?: string) => {
    let req = request(app.getHttpServer()).post("/api/auth/login");
    if (cookie) req = req.set("Cookie", cookie);
    return req.send({ username, password: passwords[username] });
  };
  const rows = () =>
    prisma.$queryRaw<SessionRow[]>`SELECT sid, sess, expire FROM session`;
  const cookieOf = (res: request.Response): string =>
    (res.headers["set-cookie"] as unknown as string[])[0].split(";")[0];

  it("lets demo and demo2 log in", async () => {
    expect((await login("demo")).status).toBe(200);
    expect((await login("demo2")).status).toBe(200);
  });

  it("stores only the user id, with an expiry in the future", async () => {
    await login("demo");

    const [row, ...rest] = await rows();
    expect(rest).toEqual([]);
    expect(row.sess.userId).toBe(SEED_USERS.demo.id);
    const stored = JSON.stringify(row.sess);
    expect(stored).not.toContain('demo"');
    expect(stored).not.toContain(passwords.demo);
    expect(stored).not.toContain("argon2");
    expect(row.expire.getTime()).toBeGreaterThan(Date.now());
  });

  it("replaces the row when logging in again with the same cookie", async () => {
    const first = await login("demo");
    const [before] = await rows();

    await login("demo", cookieOf(first));

    const after = await rows();
    expect(after).toHaveLength(1);
    expect(after[0].sid).not.toBe(before.sid);
  });

  it("removes the row on logout and then answers 401 on me", async () => {
    const cookie = cookieOf(await login("demo"));

    const out = await request(app.getHttpServer())
      .post("/api/auth/logout")
      .set("Cookie", cookie);

    expect(out.status).toBe(204);
    expect(await rows()).toEqual([]);
    const res = await request(app.getHttpServer())
      .get("/api/auth/me")
      .set("Cookie", cookie);
    expect(res.status).toBe(401);
  });

  it("answers 401 INVALID_CREDENTIALS with no new row for a wrong password", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ username: "demo", password: "wrong-password" });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("INVALID_CREDENTIALS");
    expect(await rows()).toEqual([]);
  });
});
