import { randomBytes, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import { Client } from "pg";
import {
  SEED_OBJECTIVES,
  SEED_SKILLS,
  SEED_USERS,
  runSeed,
} from "../../prisma/seed";
import {
  createTempDatabase,
  dropTempDatabase,
  migrateDeploy,
  resetDatabase,
} from "./database";
import {
  connectTestClient,
  countRows,
  insertEntry,
  insertEntryItem,
  insertSkill,
  insertTask,
} from "./support/diary-rows";

// Passwords are generated per run: no password literal lives in the repository.
const newPassword = () => randomBytes(18).toString("base64url");
const config = () => ({
  demoPassword: newPassword(),
  demo2Password: newPassword(),
});

const TABLES = {
  task: "id",
  skill: "id",
  task_skill: "task_id, skill_id",
  entry: "id",
  entry_item: "id",
} as const;

type Table = keyof typeof TABLES;
type Row = Record<string, unknown>;
type Snapshot = Record<Table, Row[]>;

/** Every column of the five diary tables, in a stable order. */
async function snapshot(client: Client): Promise<Snapshot> {
  const result = {} as Snapshot;
  for (const [table, order] of Object.entries(TABLES)) {
    result[table as Table] = (
      await client.query<Row>(`SELECT * FROM ${table} ORDER BY ${order}`)
    ).rows;
  }
  return result;
}

describe("seed diary data", () => {
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  let db: Client;
  const cfg = config();

  const rows = async (sql: string, values: unknown[] = []) =>
    (await db.query<Row>(sql, values)).rows;
  /** Fails the test when the statement matches nothing: it would prove nothing. */
  const change = async (sql: string, values: unknown[] = []) => {
    const { rowCount } = await db.query(sql, values);
    expect(rowCount).toBeGreaterThan(0);
  };
  const seed = () => runSeed(prisma, cfg);
  const seedDiary = async () => {
    await seed();
    expect(await countRows(db, "task")).toBe(6);
    expect(await countRows(db, "entry")).toBe(5);
  };
  /** Users and objectives seeded, diary tables empty. */
  const seedThenClearDiary = async () => {
    await seedDiary();
    for (const table of ["entry", "task", "skill"]) {
      await db.query(`DELETE FROM ${table}`);
    }
  };

  const taskId = async (number: number, username = "demo") => {
    const [row] = await rows(
      `SELECT t.id FROM task t JOIN app_user u ON u.id = t.user_id
       WHERE u.username = $1 AND t.number = $2`,
      [username, number],
    );
    return row.id as string;
  };
  const entryId = async (date: string, username = "demo") => {
    const [row] = await rows(
      `SELECT e.id FROM entry e JOIN app_user u ON u.id = e.user_id
       WHERE u.username = $1 AND e.entry_date = $2`,
      [username, date],
    );
    return row.id as string;
  };

  const tasks = () =>
    rows(`
      SELECT u.username, t.number, t.title, t.status::text AS status,
             t.completed_on::text AS completed_on, o.title AS objective,
             t.outcome, t.evidence, t.is_achievement,
             ARRAY(SELECT ts.position || ':' || s.name
                   FROM task_skill ts JOIN skill s ON s.id = ts.skill_id
                   WHERE ts.task_id = t.id ORDER BY ts.position) AS skills
      FROM task t
      JOIN app_user u ON u.id = t.user_id
      LEFT JOIN objective o ON o.id = t.objective_id
      ORDER BY u.username, t.number`);
  const skills = () =>
    rows(`
      SELECT u.username, s.name, s.name_key
      FROM skill s JOIN app_user u ON u.id = s.user_id
      ORDER BY u.username, s.name`);
  const entries = () =>
    rows(`
      SELECT u.username, e.entry_date::text AS entry_date
      FROM entry e JOIN app_user u ON u.id = e.user_id
      ORDER BY u.username, e.entry_date`);
  const items = () =>
    rows(`
      SELECT u.username, e.entry_date::text AS entry_date, i.position,
             t.number, i.status::text AS status, i.note,
             array_remove(ARRAY[
               CASE WHEN i.changed_objective THEN 'objective' END,
               CASE WHEN i.changed_skills THEN 'skills' END,
               CASE WHEN i.changed_outcome THEN 'outcome' END,
               CASE WHEN i.changed_evidence THEN 'evidence' END,
               CASE WHEN i.changed_achievement THEN 'achievement' END
             ], NULL) AS marks
      FROM entry_item i
      JOIN app_user u ON u.id = i.user_id
      JOIN entry e ON e.id = i.entry_id
      JOIN task t ON t.id = i.task_id
      ORDER BY u.username, e.entry_date, i.position`);

  beforeAll(async () => {
    db = await connectTestClient();
  });
  beforeEach(() => resetDatabase());
  afterAll(async () => {
    await db.end();
    await prisma.$disconnect();
  });

  describe("on an empty database", () => {
    it("creates exactly the described tasks and skills", async () => {
      await seed();

      const task = (
        username: string,
        number: number,
        title: string,
        status: string,
        completed_on: string | null,
        objective: string | null,
        skillNames: string[],
      ) => ({
        username,
        number,
        title,
        status,
        completed_on,
        objective,
        outcome: null,
        evidence: null,
        is_achievement: false,
        skills: skillNames.map((name, position) => `${position}:${name}`),
      });
      const [response, sharing, documentation] = [
        "Reducir el tiempo de respuesta",
        "Compartir conocimiento con el equipo",
        "Mejorar la documentación interna",
      ];
      expect(await tasks()).toEqual([
        {
          ...task(
            "demo",
            1,
            "Automatizar la comprobación de las copias",
            "COMPLETED",
            "2026-02-10",
            response,
            ["Automatización", "PostgreSQL"],
          ),
          outcome:
            "Las copias se comprueban solas cada noche y los fallos se detectan el mismo día",
          evidence: "https://example.com/informe-copias",
          is_achievement: true,
        },
        task(
          "demo",
          2,
          "Preparar una guía de incidencias frecuentes",
          "IN_PROGRESS",
          null,
          sharing,
          ["Documentación"],
        ),
        task(
          "demo",
          3,
          "Revisar los avisos de monitorización",
          "PAUSED",
          null,
          response,
          ["Automatización"],
        ),
        task(
          "demo",
          4,
          "Ordenar las plantillas del equipo",
          "COMPLETED",
          "2026-02-05",
          null,
          [],
        ),
        task(
          "demo",
          5,
          "Explorar un tablero de métricas",
          "IN_PROGRESS",
          null,
          null,
          [],
        ),
        task(
          "demo2",
          1,
          "Actualizar el índice de la documentación",
          "IN_PROGRESS",
          null,
          documentation,
          [],
        ),
      ]);
      expect(await skills()).toEqual([
        {
          username: "demo",
          name: "Automatización",
          name_key: "automatización",
        },
        { username: "demo", name: "Documentación", name_key: "documentación" },
        { username: "demo", name: "PostgreSQL", name_key: "postgresql" },
      ]);
    });

    it("creates exactly the described entries and items", async () => {
      await seed();

      const item = (
        username: string,
        entry_date: string,
        position: number,
        number: number,
        status: string,
        note: string,
        marks: string[] = [],
      ) => ({
        username,
        entry_date,
        position,
        number,
        status,
        note,
        marks,
      });
      const first = ["objective", "skills"];
      expect(await entries()).toEqual(
        [
          ["demo", "2026-02-03"],
          ["demo", "2026-02-05"],
          ["demo", "2026-02-10"],
          ["demo", "2026-02-12"],
          ["demo2", "2026-02-03"],
        ].map(([username, entry_date]) => ({ username, entry_date })),
      );
      expect(await items()).toEqual([
        item(
          "demo",
          "2026-02-03",
          0,
          1,
          "IN_PROGRESS",
          "Primera versión del script de comprobación",
          first,
        ),
        item(
          "demo",
          "2026-02-03",
          1,
          2,
          "IN_PROGRESS",
          "Lista de las incidencias más repetidas",
          first,
        ),
        item(
          "demo",
          "2026-02-05",
          0,
          3,
          "IN_PROGRESS",
          "Repaso de los avisos que nadie atiende",
          first,
        ),
        item("demo", "2026-02-05", 1, 4, "COMPLETED", ""),
        item(
          "demo",
          "2026-02-10",
          0,
          1,
          "COMPLETED",
          "Comprobación en marcha y documentada",
          ["outcome", "evidence", "achievement"],
        ),
        item(
          "demo",
          "2026-02-10",
          1,
          2,
          "IN_PROGRESS",
          "Redactados los tres primeros casos",
        ),
        item(
          "demo",
          "2026-02-12",
          0,
          3,
          "PAUSED",
          "A la espera de decidir qué avisos se retiran",
        ),
        item(
          "demo2",
          "2026-02-03",
          0,
          1,
          "IN_PROGRESS",
          "Revisados los primeros apartados",
          ["objective"],
        ),
      ]);
    });

    it("keeps tasks coherent with their latest item and no skill unused", async () => {
      await seedDiary();

      const latest = await rows(`
        SELECT t.status = l.status AS same_status,
               t.completed_on IS NOT DISTINCT FROM
                 CASE WHEN t.status = 'COMPLETED' THEN l.entry_date END
                 AS same_date
        FROM task t
        JOIN LATERAL (
          SELECT i.status, e.entry_date
          FROM entry_item i JOIN entry e ON e.id = i.entry_id
          WHERE i.task_id = t.id
          ORDER BY e.entry_date DESC LIMIT 1
        ) l ON true`);
      expect(latest).toEqual(
        Array.from({ length: 5 }, () => ({
          same_status: true,
          same_date: true,
        })),
      );
      expect(
        await rows(`SELECT id FROM skill s WHERE NOT EXISTS
                    (SELECT 1 FROM task_skill ts WHERE ts.skill_id = s.id)`),
      ).toEqual([]);
      expect(
        await rows(`SELECT number FROM task t WHERE NOT EXISTS
                    (SELECT 1 FROM entry_item i WHERE i.task_id = t.id)`),
      ).toEqual([{ number: 5 }]);
    });

    it("stores each skill key as its trimmed lowercase name", async () => {
      await seed();

      const found = await skills();
      expect(found).toHaveLength(3);
      for (const { name, name_key } of found) {
        expect(name_key).toBe((name as string).trim().toLowerCase());
      }
    });

    it("gives the same diary ids in a different database", async () => {
      const url = await createTempDatabase();
      const otherPrisma = new PrismaClient({ datasourceUrl: url });
      const otherDb = new Client({ connectionString: url });
      try {
        migrateDeploy(url);
        await otherDb.connect();
        await seedDiary();
        await runSeed(otherPrisma, cfg);

        const ids = (s: Snapshot) =>
          Object.keys(TABLES).map((table) =>
            s[table as Table].map((r) => r.id ?? [r.task_id, r.skill_id]),
          );
        expect(ids(await snapshot(otherDb))).toEqual(ids(await snapshot(db)));
      } finally {
        await otherDb.end();
        await otherPrisma.$disconnect();
        await dropTempDatabase(url);
      }
    });

    it("assigns the diary to the existing demo row, whatever its id", async () => {
      const existingId = randomUUID();
      await db.query(
        `INSERT INTO app_user (id, username, password_hash)
         VALUES ($1, 'demo', $2)`,
        [existingId, await argon2.hash(newPassword())],
      );

      await seed();

      const owners = async (table: Table) =>
        rows(
          `SELECT user_id, count(*)::int AS n FROM ${table}
           WHERE user_id <> $1 GROUP BY user_id ORDER BY n`,
          [SEED_USERS.demo2.id],
        );
      expect(await owners("task")).toEqual([{ user_id: existingId, n: 5 }]);
      expect(await owners("skill")).toEqual([{ user_id: existingId, n: 3 }]);
      expect(await owners("task_skill")).toEqual([
        { user_id: existingId, n: 4 },
      ]);
      expect(await owners("entry")).toEqual([{ user_id: existingId, n: 4 }]);
      expect(await owners("entry_item")).toEqual([
        { user_id: existingId, n: 7 },
      ]);
    });
  });

  describe("preserving existing data", () => {
    const expectUntouchedBySeed = async () => {
      const before = await snapshot(db);
      await seed();
      expect(await snapshot(db)).toEqual(before);
    };

    it("leaves every column when run twice", async () => {
      await seedDiary();

      await expectUntouchedBySeed();
    });

    it("respects edited tasks, entries and items", async () => {
      await seedDiary();
      await change(
        `UPDATE task SET title = 'Edited', status = 'PAUSED',
           completed_on = NULL, objective_id = NULL,
           updated_at = '2020-01-01T00:00:00Z' WHERE id = $1`,
        [await taskId(1)],
      );
      await change(
        `UPDATE entry SET updated_at = '2020-01-01T00:00:00Z' WHERE id = $1`,
        [await entryId("2026-02-03")],
      );
      await change(
        `UPDATE entry_item SET note = 'Edited', status = 'PAUSED',
           position = 7 WHERE entry_id = $1 AND task_id = $2`,
        [await entryId("2026-02-03"), await taskId(1)],
      );

      await expectUntouchedBySeed();
    });

    it("does not bring back a removed item", async () => {
      await seedDiary();
      await change(
        "DELETE FROM entry_item WHERE entry_id = $1 AND task_id = $2",
        [await entryId("2026-02-03"), await taskId(2)],
      );

      await expectUntouchedBySeed();
    });

    it("does not bring back a removed skill", async () => {
      await seedDiary();
      await change("DELETE FROM task_skill WHERE task_id = $1", [
        await taskId(2),
      ]);
      await change("DELETE FROM skill WHERE name_key = 'documentación'");

      await expectUntouchedBySeed();
    });

    it("respects records it did not create", async () => {
      await seedDiary();
      const owner = { user_id: SEED_USERS.demo.id };
      const own = await insertTask(db, { ...owner, number: 99 });
      await insertSkill(db, owner);
      const entry = await insertEntry(db, {
        ...owner,
        entry_date: "2025-01-01",
      });
      await insertEntryItem(db, {
        ...owner,
        entry_id: entry,
        task_id: own,
      });

      await expectUntouchedBySeed();
    });

    const recovered = (
      before: Snapshot,
      table: "task" | "entry",
      id: string,
    ) => ({
      ...before,
      [table]: before[table].map((r) =>
        r.id === id
          ? {
              ...r,
              created_at: expect.any(Date),
              updated_at: expect.any(Date),
            }
          : r,
      ),
    });

    it("recovers a deleted entry with its initial items", async () => {
      await seedDiary();
      const before = await snapshot(db);
      const id = await entryId("2026-02-10");
      await change("DELETE FROM entry WHERE id = $1", [id]);

      await seed();

      expect(await snapshot(db)).toEqual(recovered(before, "entry", id));
    });

    it("recovers a deleted task without entries", async () => {
      await seedDiary();
      const before = await snapshot(db);
      const id = await taskId(5);
      await change("DELETE FROM task WHERE id = $1", [id]);

      await seed();

      expect(await snapshot(db)).toEqual(recovered(before, "task", id));
    });
  });

  describe("rows that already use a natural key", () => {
    const demo = { user_id: SEED_USERS.demo.id };
    const row = async (table: Table, id: string) =>
      (await rows(`SELECT * FROM ${table} WHERE id = $1`, [id]))[0];

    it("reuses a task number without changing the task", async () => {
      await seedThenClearDiary();
      const id = await insertTask(db, { ...demo, number: 1 });
      const own = await row("task", id);

      await seed();

      expect(await row("task", id)).toEqual(own);
      expect(
        await rows("SELECT 1 FROM task_skill WHERE task_id = $1", [id]),
      ).toEqual([]);
      expect(
        await rows("SELECT 1 FROM entry_item WHERE task_id = $1", [id]),
      ).toHaveLength(2);
      // Only task 1 uses it, and that task was not created.
      expect((await skills()).map((s) => s.name_key)).toEqual([
        "automatización",
        "documentación",
      ]);
    });

    it("reuses a skill key with its spelling", async () => {
      await seedThenClearDiary();
      const id = await insertSkill(db, {
        ...demo,
        name: "POSTGRESQL",
        name_key: "postgresql",
      });
      const own = await row("skill", id);

      await seed();

      expect(await row("skill", id)).toEqual(own);
      expect(
        await rows("SELECT task_id FROM task_skill WHERE skill_id = $1", [id]),
      ).toEqual([{ task_id: await taskId(1) }]);
    });

    it("leaves an own entry on a seeded date without items", async () => {
      await seedThenClearDiary();
      const id = await insertEntry(db, { ...demo, entry_date: "2026-02-03" });
      const own = await row("entry", id);

      await seed();

      expect(await row("entry", id)).toEqual(own);
      expect(
        await rows("SELECT 1 FROM entry_item WHERE entry_id = $1", [id]),
      ).toEqual([]);
      expect(await countRows(db, "entry")).toBe(5);
      expect(await countRows(db, "entry_item")).toBe(6);
    });

    it("creates the task without an objective owned by another user", async () => {
      await seedThenClearDiary();
      await change("UPDATE objective SET user_id = $1 WHERE id = $2", [
        SEED_USERS.demo2.id,
        SEED_OBJECTIVES[0].id,
      ]);

      await seed();

      expect(
        await rows(
          `SELECT number, objective_id FROM task
           WHERE user_id = $1 AND number IN (1, 3) ORDER BY number`,
          [SEED_USERS.demo.id],
        ),
      ).toEqual([
        { number: 1, objective_id: null },
        { number: 3, objective_id: null },
      ]);
    });

    it("does not leave a task half created", async () => {
      await seedThenClearDiary();
      // Takes the id of the second skill of task 1, so the failure happens after
      // the task and its first link have been written.
      const taken = await insertSkill(db, {
        ...demo,
        id: SEED_SKILLS[1].id,
        name: "Other",
        name_key: "other",
      });
      const created = () =>
        rows(
          `SELECT t.id, ts.position FROM task t
           LEFT JOIN task_skill ts ON ts.task_id = t.id
           WHERE t.user_id = $1 AND t.number = 1 ORDER BY ts.position`,
          [demo.user_id],
        );

      await expect(seed()).rejects.toMatchObject({ code: "P2002" });
      expect(await created()).toEqual([]);

      await change("DELETE FROM skill WHERE id = $1", [taken]);
      await seed();

      expect((await created()).map((r) => r.position)).toEqual([0, 1]);
    });

    it("does not leave an entry half created", async () => {
      await seedDiary();
      const [{ id: takenId }] = await rows(
        "SELECT id FROM entry_item WHERE entry_id = $1 AND task_id = $2",
        [await entryId("2026-02-10"), await taskId(1)],
      );
      await db.query("DELETE FROM entry");
      const own = await insertTask(db, { ...demo, number: 99 });
      const entry = await insertEntry(db, {
        ...demo,
        entry_date: "2025-01-01",
      });
      await insertEntryItem(db, {
        ...demo,
        id: takenId,
        entry_id: entry,
        task_id: own,
      });
      const onDate = () =>
        rows("SELECT 1 FROM entry WHERE entry_date = '2026-02-10'");

      await expect(seed()).rejects.toMatchObject({ code: "P2002" });
      expect(await onDate()).toEqual([]);

      await change("DELETE FROM entry_item WHERE id = $1", [takenId]);
      await seed();

      expect(await onDate()).toHaveLength(1);
      expect(
        await rows("SELECT 1 FROM entry_item WHERE entry_id = $1", [
          await entryId("2026-02-10"),
        ]),
      ).toHaveLength(2);
    });
  });
});
