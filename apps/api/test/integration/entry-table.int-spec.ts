import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { resetDatabase } from "./database";
import {
  Columns,
  connectTestClient,
  countRows,
  expectRejected,
  indexDefinitions,
  insertEntry,
  insertUser,
} from "./support/diary-rows";

describe("entry table", () => {
  let db: Client;
  let userId: string;

  const entry = (columns: Columns = {}) =>
    insertEntry(db, { user_id: userId, ...columns });

  beforeAll(async () => {
    db = await connectTestClient();
  });
  beforeEach(async () => {
    await resetDatabase();
    userId = await insertUser(db);
  });
  afterAll(() => db.end());

  it("generates id and created_at and keeps the calendar date", async () => {
    const id = await entry();

    const { rows } = await db.query(
      "SELECT id, entry_date::text AS entry_date, created_at FROM entry",
    );
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(rows).toEqual([
      { id, entry_date: "2026-03-10", created_at: expect.any(Date) },
    ]);
  });

  it("requires updated_at", async () => {
    await expectRejected(entry({ updated_at: null }), {
      code: "23502",
      column: "updated_at",
    });
  });

  it("rejects a second entry on the same date for the same user", async () => {
    await entry();

    await expectRejected(entry(), {
      code: "23505",
      constraint: "entry_user_id_entry_date_key",
    });
    expect(await countRows(db, "entry")).toBe(1);
  });

  it("accepts the same date for another user", async () => {
    await entry();
    await entry({ user_id: await insertUser(db) });

    expect(await countRows(db, "entry")).toBe(2);
  });

  it("rejects a missing date", async () => {
    await expectRejected(entry({ entry_date: null }), {
      code: "23502",
      column: "entry_date",
    });
  });

  it("rejects a missing user", async () => {
    await expectRejected(entry({ user_id: null }), {
      code: "23502",
      column: "user_id",
    });
  });

  it("rejects an unknown user", async () => {
    await expectRejected(entry({ user_id: randomUUID() }), {
      code: "23503",
      constraint: "entry_user_id_fkey",
    });
  });

  it("rejects deleting a user that only has an entry", async () => {
    await entry();

    await expectRejected(
      db.query("DELETE FROM app_user WHERE id = $1", [userId]),
      { code: "23503", constraint: "entry_user_id_fkey" },
    );
    expect(await countRows(db, "entry")).toBe(1);
  });

  it("has a unique index on (id, user_id), in that order", async () => {
    expect(await indexDefinitions(db, "entry")).toContainEqual(
      expect.stringMatching(/^CREATE UNIQUE INDEX .*\(id, user_id\)$/),
    );
  });
});
