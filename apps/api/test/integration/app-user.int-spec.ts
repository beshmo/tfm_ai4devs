import { PrismaClient } from "@prisma/client";
import { resetDatabase } from "./database";

describe("app_user table", () => {
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });

  beforeEach(() => resetDatabase());
  afterAll(() => prisma.$disconnect());

  it("rejects a second user with the same username", async () => {
    await prisma.$executeRaw`INSERT INTO app_user (username, password_hash) VALUES ('alice', 'h1')`;

    await expect(
      prisma.$executeRaw`INSERT INTO app_user (username, password_hash) VALUES ('alice', 'h2')`,
    ).rejects.toThrow(/23505/);

    const rows = await prisma.$queryRaw<{ password_hash: string }[]>`
      SELECT password_hash FROM app_user WHERE username = 'alice'`;
    expect(rows).toEqual([{ password_hash: "h1" }]);
  });

  it("generates the id and created_at in the database", async () => {
    await prisma.$executeRaw`INSERT INTO app_user (username, password_hash) VALUES ('bob', 'h')`;

    const [row] = await prisma.$queryRaw<{ id: string; created_at: Date }[]>`
      SELECT id::text AS id, created_at FROM app_user WHERE username = 'bob'`;
    expect(row.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(row.created_at).toBeInstanceOf(Date);
  });

  it("rejects a user without password_hash", async () => {
    await expect(
      prisma.$executeRaw`INSERT INTO app_user (username) VALUES ('carol')`,
    ).rejects.toThrow();
  });

  it("leaves the table empty for the next test", async () => {
    const [{ count }] = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT count(*) AS count FROM app_user`;
    expect(Number(count)).toBe(0);
  });
});
