import { PrismaClient } from "@prisma/client";
import { resetDatabase } from "./database";

describe("session table", () => {
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });

  beforeEach(() => resetDatabase());
  afterAll(() => prisma.$disconnect());

  it("stores and returns a session row", async () => {
    const expire = new Date("2030-01-01T10:00:00.000Z");
    await prisma.$executeRaw`
      INSERT INTO session (sid, sess, expire)
      VALUES ('sid-1', '{"userId":"u1"}'::json, ${expire})`;

    const [row] = await prisma.$queryRaw<
      { sid: string; sess: { userId: string }; expire: Date }[]
    >`SELECT sid, sess, expire FROM session WHERE sid = 'sid-1'`;
    expect(row.sess).toEqual({ userId: "u1" });
    expect(row.expire.toISOString()).toBe(expire.toISOString());
  });

  it("rejects a duplicate session identifier", async () => {
    await prisma.$executeRaw`
      INSERT INTO session (sid, sess, expire) VALUES ('dup', '{}'::json, now())`;
    await expect(
      prisma.$executeRaw`
        INSERT INTO session (sid, sess, expire) VALUES ('dup', '{}'::json, now())`,
    ).rejects.toThrow(/23505/);
  });

  it("indexes the expiry column as IDX_session_expire", async () => {
    const rows = await prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes
      WHERE tablename = 'session' AND indexname = 'IDX_session_expire'`;
    expect(rows).toHaveLength(1);
    expect(rows[0].indexdef).toMatch(/\(expire\)/);
  });
});
