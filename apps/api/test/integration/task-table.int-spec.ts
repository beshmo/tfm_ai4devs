import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { resetDatabase } from "./database";
import {
  Columns,
  connectTestClient,
  countRows,
  expectRejected,
  indexDefinitions,
  insertObjective,
  insertTask,
  insertUser,
} from "./support/diary-rows";

describe("task table", () => {
  let db: Client;
  let userId: string;
  let otherUserId: string;

  const task = (columns: Columns = {}) =>
    insertTask(db, { user_id: userId, ...columns });
  const read = async (id: string) =>
    (
      await db.query(
        `SELECT title, status::text AS status,
                completed_on::text AS completed_on, objective_id
         FROM task WHERE id = $1`,
        [id],
      )
    ).rows[0];
  const update = (id: string, column: string, value: unknown) =>
    db.query(
      `UPDATE task SET ${column} = $2, updated_at = now() WHERE id = $1`,
      [id, value],
    );

  beforeAll(async () => {
    db = await connectTestClient();
  });
  beforeEach(async () => {
    await resetDatabase();
    userId = await insertUser(db);
    otherUserId = await insertUser(db);
  });
  afterAll(() => db.end());

  it("generates the defaults and leaves the optional columns empty", async () => {
    const id = await task();

    const { rows } = await db.query("SELECT * FROM task");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(rows).toEqual([
      expect.objectContaining({
        id,
        status: "IN_PROGRESS",
        is_achievement: false,
        completed_on: null,
        objective_id: null,
        outcome: null,
        evidence: null,
        created_at: expect.any(Date),
      }),
    ]);
  });

  it("requires updated_at", async () => {
    await expectRejected(task({ updated_at: null }), {
      code: "23502",
      column: "updated_at",
    });
  });

  it("rejects an unknown status", async () => {
    await expectRejected(task({ status: "DONE" }), { code: "22P02" });
    await task({ status: "PAUSED" });
  });

  it("accepts a title of 200 characters and rejects one of 201", async () => {
    const title = "a".repeat(200);
    const id = await task({ title });

    await expectRejected(task({ number: 2, title: "a".repeat(201) }), {
      code: "22001",
    });
    expect((await read(id)).title).toBe(title);
    expect(await countRows(db, "task")).toBe(1);
  });

  it.each(["outcome", "evidence"])(
    "rejects a %s of 4001 characters",
    async (column) => {
      await task({ [column]: "a".repeat(4000) });

      await expectRejected(task({ number: 2, [column]: "a".repeat(4001) }), {
        code: "22001",
      });
      expect(await countRows(db, "task")).toBe(1);
    },
  );

  it.each(["", "   "])("rejects the blank title %j", async (title) => {
    const rejected = { code: "23514", constraint: "task_title_not_blank" };
    const id = await task({ title: " a " });

    await expectRejected(task({ number: 2, title }), rejected);
    await expectRejected(update(id, "title", title), rejected);
    expect((await read(id)).title).toBe(" a ");
    expect(await countRows(db, "task")).toBe(1);
  });

  it("rejects a repeated number for the same user", async () => {
    const id = await task({ title: "First" });

    await expectRejected(task({ title: "Second" }), {
      code: "23505",
      constraint: "task_user_id_number_key",
    });
    expect((await read(id)).title).toBe("First");
    expect(await countRows(db, "task")).toBe(1);
  });

  it("accepts the same number for another user", async () => {
    await task();
    await task({ user_id: otherUserId });

    expect(await countRows(db, "task")).toBe(2);
  });

  it("rejects the number zero", async () => {
    await expectRejected(task({ number: 0 }), {
      code: "23514",
      constraint: "task_number_positive",
    });
    await task({ number: 1 });
  });

  const completion = {
    code: "23514",
    constraint: "task_completed_on_iff_completed",
  };

  it("rejects a completed task without date", async () => {
    await expectRejected(task({ status: "COMPLETED" }), completion);
  });

  it.each(["IN_PROGRESS", "PAUSED"])(
    "rejects a %s task with a completion date",
    async (status) => {
      await expectRejected(
        task({ status, completed_on: "2026-03-10" }),
        completion,
      );
      await task({ status });
    },
  );

  it("accepts a completed task with date", async () => {
    const id = await task({
      status: "COMPLETED",
      completed_on: "2026-03-10",
    });

    expect((await read(id)).completed_on).toBe("2026-03-10");
  });

  it("rejects reopening a task without clearing the date", async () => {
    const id = await task({
      status: "COMPLETED",
      completed_on: "2026-03-10",
    });

    await expectRejected(update(id, "status", "IN_PROGRESS"), completion);
    expect(await read(id)).toMatchObject({
      status: "COMPLETED",
      completed_on: "2026-03-10",
    });
  });

  it("accepts no objective or one of the same user", async () => {
    const objectiveId = await insertObjective(db, userId);
    const without = await task();
    const linked = await task({ number: 2, objective_id: objectiveId });

    expect((await read(without)).objective_id).toBeNull();
    expect((await read(linked)).objective_id).toBe(objectiveId);
  });

  const objectiveKey = {
    code: "23503",
    constraint: "task_objective_id_user_id_fkey",
  };

  it("rejects an unknown objective", async () => {
    await expectRejected(task({ objective_id: randomUUID() }), objectiveKey);
  });

  it("rejects the objective of another user, on insert and update", async () => {
    const own = await insertObjective(db, userId);
    const foreign = await insertObjective(db, otherUserId);
    const id = await task({ objective_id: own });

    await expectRejected(
      task({ number: 2, objective_id: foreign }),
      objectiveKey,
    );
    await expectRejected(update(id, "objective_id", foreign), objectiveKey);
    expect((await read(id)).objective_id).toBe(own);
    expect(await countRows(db, "task")).toBe(1);
  });

  it("rejects deleting an objective with tasks", async () => {
    const objectiveId = await insertObjective(db, userId);
    await task({ objective_id: objectiveId });

    await expectRejected(
      db.query("DELETE FROM objective WHERE id = $1", [objectiveId]),
      objectiveKey,
    );
    expect(await countRows(db, "objective")).toBe(1);
    expect(await countRows(db, "task")).toBe(1);
  });

  it("rejects changing the owner of an objective with tasks", async () => {
    const objectiveId = await insertObjective(db, userId);
    // No skills, no entries and a free number for the other user: only the
    // objective foreign key can stop the task from following the objective.
    const id = await task({ objective_id: objectiveId });

    await expectRejected(
      db.query("UPDATE objective SET user_id = $2 WHERE id = $1", [
        objectiveId,
        otherUserId,
      ]),
      objectiveKey,
    );
    const { rows } = await db.query(
      `SELECT o.user_id AS objective_owner, t.user_id AS task_owner
       FROM task t JOIN objective o ON o.id = t.objective_id WHERE t.id = $1`,
      [id],
    );
    expect(rows).toEqual([{ objective_owner: userId, task_owner: userId }]);
  });

  it("rejects a missing user", async () => {
    await expectRejected(task({ user_id: null }), {
      code: "23502",
      column: "user_id",
    });
  });

  it("rejects an unknown user", async () => {
    await expectRejected(task({ user_id: randomUUID() }), {
      code: "23503",
      constraint: "task_user_id_fkey",
    });
  });

  it("rejects deleting a user that only has a task", async () => {
    await task();

    await expectRejected(
      db.query("DELETE FROM app_user WHERE id = $1", [userId]),
      { code: "23503", constraint: "task_user_id_fkey" },
    );
    expect(await countRows(db, "task")).toBe(1);
  });

  it.each([
    /^CREATE INDEX .*\(user_id, completed_on\)$/,
    /^CREATE INDEX .*\(objective_id\)$/,
    /^CREATE UNIQUE INDEX .*\(id, user_id\)$/,
  ])("has an index matching %s", async (index) => {
    expect(await indexDefinitions(db, "task")).toContainEqual(
      expect.stringMatching(index),
    );
  });
});
