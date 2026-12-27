import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { resetDatabase } from "./database";

interface ObjectiveRow {
  id: string;
  title: string;
  description: string | null;
  measurement: string | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

// `updated_at` has no database default: every statement must give it, or the
// row would be rejected for that reason instead of the one under test.
describe("objective table", () => {
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  let userId: string;

  const insert = (title: string | null, owner: string | null = userId) =>
    prisma.$executeRaw`
      INSERT INTO objective (user_id, title, updated_at)
      VALUES (${owner}::uuid, ${title}, now())`;
  const objectives = () =>
    prisma.$queryRaw<ObjectiveRow[]>`
      SELECT id::text AS id, title, description, measurement,
             archived_at, created_at, updated_at
      FROM objective`;
  const indexes = () =>
    prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'objective'`;

  beforeEach(async () => {
    await resetDatabase();
    userId = randomUUID();
    await prisma.$executeRaw`
      INSERT INTO app_user (id, username, password_hash)
      VALUES (${userId}::uuid, 'alice', 'h')`;
  });
  afterAll(() => prisma.$disconnect());

  it("generates id and created_at and leaves optional columns empty", async () => {
    await insert("Learn something");

    const [row] = await objectives();
    expect(row.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(row.created_at).toBeInstanceOf(Date);
    expect(row.updated_at).toBeInstanceOf(Date);
    expect(row.description).toBeNull();
    expect(row.measurement).toBeNull();
    expect(row.archived_at).toBeNull();
  });

  it("accepts two objectives with the same title", async () => {
    await insert("Same title");
    await insert("Same title");

    const rows = await objectives();
    expect(rows).toHaveLength(2);
    expect(rows[0].id).not.toBe(rows[1].id);
  });

  it("accepts a title of 200 characters without truncating it", async () => {
    const title = "a".repeat(200);

    await insert(title);

    expect((await objectives()).map((r) => r.title)).toEqual([title]);
  });

  it("rejects a title of 201 characters", async () => {
    await expect(insert("a".repeat(201))).rejects.toThrow(/22001/);
    expect(await objectives()).toEqual([]);
  });

  it("rejects a description of 2001 characters", async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO objective (user_id, title, description, updated_at)
        VALUES (${userId}::uuid, 'Title', ${"a".repeat(2001)}, now())`,
    ).rejects.toThrow(/22001/);
    expect(await objectives()).toEqual([]);
  });

  it("rejects a measurement of 2001 characters", async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO objective (user_id, title, measurement, updated_at)
        VALUES (${userId}::uuid, 'Title', ${"a".repeat(2001)}, now())`,
    ).rejects.toThrow(/22001/);
    expect(await objectives()).toEqual([]);
  });

  it("rejects an empty title", async () => {
    await expect(insert("")).rejects.toThrow(
      /23514[\s\S]*objective_title_not_blank/,
    );
    expect(await objectives()).toEqual([]);
  });

  it("rejects a title with only spaces", async () => {
    await expect(insert("   ")).rejects.toThrow(
      /23514[\s\S]*objective_title_not_blank/,
    );
    expect(await objectives()).toEqual([]);
  });

  it("rejects a missing title", async () => {
    await expect(insert(null)).rejects.toThrow(/23502/);
    expect(await objectives()).toEqual([]);
  });

  it("rejects blanking an existing title and keeps it", async () => {
    await insert("Keep me");

    await expect(
      prisma.$executeRaw`UPDATE objective SET title = '   ', updated_at = now()`,
    ).rejects.toThrow(/23514[\s\S]*objective_title_not_blank/);
    expect((await objectives()).map((r) => r.title)).toEqual(["Keep me"]);
  });

  it("rejects an unknown user", async () => {
    await expect(insert("Title", randomUUID())).rejects.toThrow(
      /23503[\s\S]*objective_user_id_fkey/,
    );
    expect(await objectives()).toEqual([]);
  });

  it("rejects a missing user", async () => {
    await expect(insert("Title", null)).rejects.toThrow(/23502/);
    expect(await objectives()).toEqual([]);
  });

  it("rejects deleting a user that has objectives", async () => {
    await insert("Title");

    await expect(
      prisma.$executeRaw`DELETE FROM app_user WHERE id = ${userId}::uuid`,
    ).rejects.toThrow(/23503[\s\S]*objective_user_id_fkey/);

    const [{ count }] = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT count(*) AS count FROM app_user`;
    expect(Number(count)).toBe(1);
    expect(await objectives()).toHaveLength(1);
  });

  it("has a unique index on (id, user_id), in that order", async () => {
    expect((await indexes()).map((i) => i.indexdef)).toContainEqual(
      expect.stringMatching(/^CREATE UNIQUE INDEX .*\(id, user_id\)$/),
    );
  });

  it("has an index on user_id", async () => {
    expect((await indexes()).map((i) => i.indexdef)).toContainEqual(
      expect.stringMatching(/^CREATE INDEX .*\(user_id\)$/),
    );
  });
});
