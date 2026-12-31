import { Client } from "pg";
import { resetDatabase } from "./database";
import {
  Columns,
  connectTestClient,
  countRows,
  expectRejected,
  indexDefinitions,
  insertSkill,
  insertTask,
  insertTaskSkill,
  insertUser,
} from "./support/diary-rows";

describe("task_skill table", () => {
  let db: Client;
  let userId: string;
  let otherUserId: string;
  let taskId: string;
  let skillId: string;

  const link = (columns: Columns = {}) =>
    insertTaskSkill(db, {
      task_id: taskId,
      skill_id: skillId,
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
    skillId = await insertSkill(db, { user_id: userId });
  });
  afterAll(() => db.end());

  it("rejects linking the same pair twice", async () => {
    await link();

    await expectRejected(link({ position: 1 }), {
      code: "23505",
      constraint: "task_skill_pkey",
    });
    expect(await countRows(db, "task_skill")).toBe(1);
  });

  it("rejects the position -1 and accepts 0", async () => {
    await expectRejected(link({ position: -1 }), {
      code: "23514",
      constraint: "task_skill_position_non_negative",
    });
    await link({ position: 0 });
  });

  it("rejects the skill of another user under the task owner", async () => {
    const foreign = await insertSkill(db, { user_id: otherUserId });

    await expectRejected(link({ skill_id: foreign }), {
      code: "23503",
      constraint: "task_skill_skill_id_user_id_fkey",
    });
    await link();
  });

  it("rejects the task of another user under the skill owner", async () => {
    const foreign = await insertTask(db, { user_id: otherUserId });

    await expectRejected(link({ task_id: foreign }), {
      code: "23503",
      constraint: "task_skill_task_id_user_id_fkey",
    });
    await link();
  });

  it("rejects a skill and a task of different users under the other owner", async () => {
    const foreignSkill = await insertSkill(db, { user_id: otherUserId });
    const foreignTask = await insertTask(db, { user_id: otherUserId });

    await expectRejected(
      link({ skill_id: foreignSkill, user_id: otherUserId }),
      { code: "23503", constraint: "task_skill_task_id_user_id_fkey" },
    );
    await expectRejected(link({ task_id: foreignTask, user_id: otherUserId }), {
      code: "23503",
      constraint: "task_skill_skill_id_user_id_fkey",
    });
    expect(await countRows(db, "task_skill")).toBe(0);
  });

  it("deletes the links of a deleted task and keeps the skill", async () => {
    await link();

    await db.query("DELETE FROM task WHERE id = $1", [taskId]);

    expect(await countRows(db, "task")).toBe(0);
    expect(await countRows(db, "task_skill")).toBe(0);
    expect(await countRows(db, "skill")).toBe(1);
  });

  it("rejects deleting a skill in use", async () => {
    await link();

    await expectRejected(
      db.query("DELETE FROM skill WHERE id = $1", [skillId]),
      { code: "23503", constraint: "task_skill_skill_id_user_id_fkey" },
    );
    expect(await countRows(db, "skill")).toBe(1);
    expect(await countRows(db, "task_skill")).toBe(1);
  });

  it("has an index on skill_id", async () => {
    expect(await indexDefinitions(db, "task_skill")).toContainEqual(
      expect.stringMatching(/^CREATE INDEX .*\(skill_id\)$/),
    );
  });
});
