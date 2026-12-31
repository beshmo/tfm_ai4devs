import { randomUUID } from "node:crypto";
import { Client } from "pg";

// Plain `pg` on purpose: its errors expose `code` and `constraint` as fields.
// Each helper gives only the mandatory columns; tests add or override the rest.
// Column names come from the test code, values are always bound parameters.

export type Columns = Record<string, unknown>;

export async function connectTestClient(): Promise<Client> {
  const client = new Client({
    connectionString: process.env.TEST_DATABASE_URL,
  });
  await client.connect();
  return client;
}

async function insert(
  db: Client,
  table: string,
  columns: Columns,
): Promise<Record<string, unknown>> {
  const names = Object.keys(columns);
  const { rows } = await db.query<Record<string, unknown>>(
    `INSERT INTO ${table} (${names.join(", ")})
     VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")})
     RETURNING *`,
    Object.values(columns),
  );
  return rows[0];
}

const insertReturningId = async (
  db: Client,
  table: string,
  columns: Columns,
): Promise<string> => (await insert(db, table, columns)).id as string;

export const insertUser = (db: Client, columns: Columns = {}) =>
  insertReturningId(db, "app_user", {
    username: randomUUID(),
    password_hash: "h",
    ...columns,
  });

export const insertObjective = (db: Client, userId: string) =>
  insertReturningId(db, "objective", {
    user_id: userId,
    title: "Objective",
    updated_at: new Date(),
  });

export const insertTask = (db: Client, columns: Columns) =>
  insertReturningId(db, "task", {
    number: 1,
    title: "Task",
    updated_at: new Date(),
    ...columns,
  });

export const insertSkill = (db: Client, columns: Columns) =>
  insertReturningId(db, "skill", {
    name: "Kubernetes",
    name_key: "kubernetes",
    ...columns,
  });

export const insertTaskSkill = (db: Client, columns: Columns) =>
  insert(db, "task_skill", { position: 0, ...columns });

export const insertEntry = (db: Client, columns: Columns) =>
  insertReturningId(db, "entry", {
    entry_date: "2026-03-10",
    updated_at: new Date(),
    ...columns,
  });

export const insertEntryItem = (db: Client, columns: Columns) =>
  insertReturningId(db, "entry_item", {
    position: 0,
    status: "IN_PROGRESS",
    ...columns,
  });

export async function countRows(db: Client, table: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM ${table}`,
  );
  return rows[0].n;
}

export async function indexDefinitions(
  db: Client,
  table: string,
): Promise<string[]> {
  const { rows } = await db.query<{ indexdef: string }>(
    `SELECT indexdef FROM pg_indexes
     WHERE schemaname = 'public' AND tablename = $1`,
    [table],
  );
  return rows.map((r) => r.indexdef);
}

/** The statement must fail with this SQLSTATE and, when given, constraint or column. */
export async function expectRejected(
  statement: Promise<unknown>,
  expected: { code: string; constraint?: string; column?: string },
): Promise<void> {
  await expect(statement).rejects.toMatchObject(expected);
}
