import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { resetDatabase } from "./database";
import {
  Columns,
  connectTestClient,
  countRows,
  expectRejected,
  indexDefinitions,
  insertSkill,
  insertUser,
} from "./support/diary-rows";

describe("skill table", () => {
  let db: Client;
  let userId: string;

  const skill = (columns: Columns = {}) =>
    insertSkill(db, { user_id: userId, ...columns });

  beforeAll(async () => {
    db = await connectTestClient();
  });
  beforeEach(async () => {
    await resetDatabase();
    userId = await insertUser(db);
  });
  afterAll(() => db.end());

  it("generates id and created_at", async () => {
    const id = await skill();

    const { rows } = await db.query("SELECT * FROM skill");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(rows).toEqual([
      expect.objectContaining({ id, created_at: expect.any(Date) }),
    ]);
  });

  it("rejects a repeated key for the same user", async () => {
    await skill();

    await expectRejected(skill({ name: "KUBERNETES" }), {
      code: "23505",
      constraint: "skill_user_id_name_key_key",
    });
    expect(await countRows(db, "skill")).toBe(1);
  });

  it("accepts the same key for another user", async () => {
    await skill();
    await skill({ user_id: await insertUser(db) });

    expect(await countRows(db, "skill")).toBe(2);
  });

  it.each(["", "   "])("rejects the blank name %j", async (name) => {
    await expectRejected(skill({ name }), {
      code: "23514",
      constraint: "skill_name_not_blank",
    });
    await skill({ name: " a " });
  });

  it.each(["", "   ", " kubernetes", "kubernetes "])(
    "rejects the key %j, which is not normalized",
    async (name_key) => {
      await expectRejected(skill({ name_key }), {
        code: "23514",
        constraint: "skill_name_key_normalized",
      });
      await skill({ name_key: "kubernetes" });
    },
  );

  it.each(["name", "name_key"])(
    "accepts a %s of 60 characters and rejects one of 61",
    async (column) => {
      await skill({ [column]: "a".repeat(60) });

      await expectRejected(
        skill({ name_key: "other", [column]: "b".repeat(61) }),
        { code: "22001" },
      );
      expect(await countRows(db, "skill")).toBe(1);
    },
  );

  it("rejects a missing user", async () => {
    await expectRejected(skill({ user_id: null }), {
      code: "23502",
      column: "user_id",
    });
  });

  it("rejects an unknown user", async () => {
    await expectRejected(skill({ user_id: randomUUID() }), {
      code: "23503",
      constraint: "skill_user_id_fkey",
    });
  });

  it("rejects deleting a user that only has a skill", async () => {
    await skill();

    await expectRejected(
      db.query("DELETE FROM app_user WHERE id = $1", [userId]),
      { code: "23503", constraint: "skill_user_id_fkey" },
    );
    expect(await countRows(db, "skill")).toBe(1);
  });

  it("has a unique index on (id, user_id), in that order", async () => {
    expect(await indexDefinitions(db, "skill")).toContainEqual(
      expect.stringMatching(/^CREATE UNIQUE INDEX .*\(id, user_id\)$/),
    );
  });
});
