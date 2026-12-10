import { PrismaClient } from "@prisma/client";
import { SEED_USERS } from "../../../prisma/seed";
import {
  createIsolationContext,
  expectNotFound,
  expectUnchanged,
  type IsolationContext,
} from "../support/isolation";

interface SessionRow {
  sess: { userId?: string };
}

describe("isolation between demo and demo2: identity", () => {
  let ctx: IsolationContext;
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });

  // A fresh context per test: they log out and reset the database.
  beforeEach(async () => {
    ctx = await createIsolationContext();
  });
  afterEach(async () => {
    await ctx.close();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("answers each user with their own username, never the other's", async () => {
    const [demo, demo2] = await Promise.all([
      ctx.as.demo.get("/api/auth/me"),
      ctx.as.demo2.get("/api/auth/me"),
    ]);

    expect(demo.status).toBe(200);
    expect(demo.body.username).toBe("demo");
    expect(demo2.status).toBe(200);
    expect(demo2.body.username).toBe("demo2");
  });

  it("ignores a foreign userId in the query string and identity headers", async () => {
    const res = await ctx.as.demo
      .get(`/api/auth/me?userId=${ctx.ids.demo2.id}`)
      .set("X-User-Id", ctx.ids.demo2.id)
      .set("X-Username", "demo2");

    expect(res.status).toBe(200);
    expect(res.body).toEqual(expect.objectContaining({ username: "demo" }));
    expect(res.body.username).not.toBe("demo2");
  });

  it("keeps demo2 logged in when demo logs out, and rejects demo afterwards", async () => {
    const out = await ctx.as.demo.post("/api/auth/logout");
    expect(out.status).toBe(204);

    const demo2 = await ctx.as.demo2.get("/api/auth/me");
    expect(demo2.status).toBe(200);
    expect(demo2.body.username).toBe("demo2");
    const demo = await ctx.as.demo.get("/api/auth/me");
    expect(demo.status).toBe(401);
  });

  it("gives each user a distinct cookie and a session row with their own user id", async () => {
    expect(ctx.as.demo.cookie).not.toBe(ctx.as.demo2.cookie);
    const rows = await prisma.$queryRaw<SessionRow[]>`SELECT sess FROM session`;
    expect(rows.map((r) => r.sess.userId).sort()).toEqual(
      [SEED_USERS.demo.id, SEED_USERS.demo2.id].sort(),
    );
  });

  describe("helpers", () => {
    it("expectUnchanged passes when the foreign action does not alter what the owner reads", async () => {
      await expectUnchanged(
        () => ctx.as.demo2.get("/api/auth/me"),
        () => ctx.as.demo.post("/api/auth/logout"),
      );
    });

    it("expectUnchanged fails when the foreign action alters what the owner reads", async () => {
      await expect(
        expectUnchanged(
          () => ctx.as.demo.get("/api/auth/me"),
          () => ctx.as.demo.post("/api/auth/logout"),
        ),
      ).rejects.toThrow();
    });

    it("expectNotFound accepts a 404 NOT_FOUND and rejects a 200", async () => {
      const missing = await ctx.as.demo2.get("/api/does-not-exist");
      const ok = await ctx.as.demo2.get("/api/auth/me");

      expect(() => expectNotFound(missing)).not.toThrow();
      expect(() => expectNotFound(ok)).toThrow();
    });
  });
});
