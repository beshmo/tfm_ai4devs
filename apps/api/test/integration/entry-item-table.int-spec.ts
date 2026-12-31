import { Client } from "pg";
import { resetDatabase } from "./database";
import {
  Columns,
  connectTestClient,
  countRows,
  expectRejected,
  indexDefinitions,
  insertEntry,
  insertEntryItem,
  insertSkill,
  insertTask,
  insertTaskSkill,
  insertUser,
} from "./support/diary-rows";

describe("entry_item table", () => {
  let db: Client;
  let userId: string;
  let otherUserId: string;
  let taskId: string;
  let entryId: string;

  const item = (columns: Columns = {}) =>
    insertEntryItem(db, {
      entry_id: entryId,
      task_id: taskId,
      user_id: userId,
      ...columns,
    });

  beforeAll(async () => {
    db = await connectTestClient();
  });
  beforeEach(async () => {
    await resetDatabase();
    userId = await insertUser(db);
    otherUserId = await insertUser(db);
    taskId = await insertTask(db, { user_id: userId });
    entryId = await insertEntry(db, { user_id: userId });
  });
  afterAll(() => db.end());

  it("generates id and defaults to an empty note and false marks", async () => {
    const id = await item();

    const { rows } = await db.query("SELECT * FROM entry_item");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(rows).toEqual([
      expect.objectContaining({
        id,
        note: "",
        changed_objective: false,
        changed_skills: false,
        changed_outcome: false,
        changed_evidence: false,
        changed_achievement: false,
      }),
    ]);
  });

  it("rejects a missing status", async () => {
    await expectRejected(item({ status: null }), {
      code: "23502",
      column: "status",
    });
  });

  it("rejects the same task twice in an entry", async () => {
    await item();

    await expectRejected(item({ position: 1 }), {
      code: "23505",
      constraint: "entry_item_entry_id_task_id_key",
    });
    expect(await countRows(db, "entry_item")).toBe(1);
  });

  it("rejects the position -1 and accepts 0", async () => {
    await expectRejected(item({ position: -1 }), {
      code: "23514",
      constraint: "entry_item_position_non_negative",
    });
    await item({ position: 0 });
  });

  it("rejects the task of another user under the entry owner", async () => {
    const foreign = await insertTask(db, { user_id: otherUserId });

    await expectRejected(item({ task_id: foreign }), {
      code: "23503",
      constraint: "entry_item_task_id_user_id_fkey",
    });
    await item();
  });

  it("rejects the entry of another user under the task owner", async () => {
    const foreign = await insertEntry(db, { user_id: otherUserId });

    await expectRejected(item({ entry_id: foreign }), {
      code: "23503",
      constraint: "entry_item_entry_id_user_id_fkey",
    });
    await item();
  });

  it("rejects an entry and a task of different users under the other owner", async () => {
    const foreignEntry = await insertEntry(db, { user_id: otherUserId });
    const foreignTask = await insertTask(db, { user_id: otherUserId });

    await expectRejected(
      item({ entry_id: foreignEntry, user_id: otherUserId }),
      { code: "23503", constraint: "entry_item_task_id_user_id_fkey" },
    );
    await expectRejected(item({ task_id: foreignTask, user_id: otherUserId }), {
      code: "23503",
      constraint: "entry_item_entry_id_user_id_fkey",
    });
    expect(await countRows(db, "entry_item")).toBe(0);
  });

  it("rejects deleting a mentioned task and keeps its skill links", async () => {
    const skillId = await insertSkill(db, { user_id: userId });
    await insertTaskSkill(db, {
      task_id: taskId,
      skill_id: skillId,
      user_id: userId,
    });
    await item();

    await expectRejected(db.query("DELETE FROM task WHERE id = $1", [taskId]), {
      code: "23503",
      constraint: "entry_item_task_id_user_id_fkey",
    });
    expect(await countRows(db, "task")).toBe(1);
    expect(await countRows(db, "task_skill")).toBe(1);
    expect(await countRows(db, "entry_item")).toBe(1);
  });

  it("deletes the items of a deleted entry and keeps the tasks", async () => {
    await item();

    await db.query("DELETE FROM entry WHERE id = $1", [entryId]);

    expect(await countRows(db, "entry")).toBe(0);
    expect(await countRows(db, "entry_item")).toBe(0);
    expect(await countRows(db, "task")).toBe(1);
  });

  it("has an index on task_id", async () => {
    expect(await indexDefinitions(db, "entry_item")).toContainEqual(
      expect.stringMatching(/^CREATE INDEX .*\(task_id\)$/),
    );
  });
});
