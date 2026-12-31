import { randomBytes, randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import { SEED_OBJECTIVES, SEED_USERS, runSeed } from "../../prisma/seed";
import {
  createTempDatabase,
  dropTempDatabase,
  migrateDeploy,
  resetDatabase,
} from "./database";

// Passwords are generated per run: no password literal lives in the repository.
const newPassword = () => randomBytes(18).toString("base64url");
const config = () => ({
  demoPassword: newPassword(),
  demo2Password: newPassword(),
});

interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  created_at: Date;
}

interface ObjectiveRow {
  id: string;
  user_id: string;
  username: string;
  title: string;
  description: string | null;
  measurement: string | null;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

describe("seed", () => {
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  const users = (client: PrismaClient = prisma) =>
    client.$queryRaw<UserRow[]>`
      SELECT id::text AS id, username, password_hash, created_at
      FROM app_user ORDER BY username`;
  const objectives = (client: PrismaClient = prisma) =>
    client.$queryRaw<ObjectiveRow[]>`
      SELECT o.id::text AS id, o.user_id::text AS user_id, u.username, o.title,
             o.description, o.measurement, o.archived_at, o.created_at,
             o.updated_at
      FROM objective o JOIN app_user u ON u.id = o.user_id
      ORDER BY u.username, o.title`;

  /** Identifier and owner of every seeded diary row. */
  const diaryKeys = () =>
    prisma.$queryRaw<{ kind: string; id: string; user_id: string }[]>`
      SELECT 'task' AS kind, id::text AS id, user_id::text AS user_id FROM task
      UNION ALL SELECT 'skill', id::text, user_id::text FROM skill
      UNION ALL SELECT 'task_skill', task_id::text || skill_id::text,
                       user_id::text FROM task_skill
      UNION ALL SELECT 'entry', id::text, user_id::text FROM entry
      UNION ALL SELECT 'entry_item', id::text, user_id::text FROM entry_item
      ORDER BY kind, id`;
  const linkedTasks = (objectiveId: string) =>
    prisma.$queryRaw<{ id: string }[]>`
      SELECT id::text AS id FROM task
      WHERE objective_id = ${objectiveId}::uuid`;
  /** Fails when there is nothing to unlink: the test would prove nothing. */
  const unlinkTasks = async (objectiveId: string) =>
    expect(
      await prisma.$executeRaw`
        UPDATE task SET objective_id = NULL
        WHERE objective_id = ${objectiveId}::uuid`,
    ).toBeGreaterThan(0);

  beforeEach(() => resetDatabase());
  afterAll(() => prisma.$disconnect());

  it("creates exactly the demo and demo2 users with fixed ids", async () => {
    await runSeed(prisma, config());

    const rows = await users();
    expect(rows.map((r) => r.username)).toEqual(["demo", "demo2"]);
    expect(rows.map((r) => r.id)).toEqual([
      SEED_USERS.demo.id,
      SEED_USERS.demo2.id,
    ]);
    expect(SEED_USERS.demo.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(SEED_USERS.demo.id).not.toBe(SEED_USERS.demo2.id);
  });

  it("gives the same ids in a different database", async () => {
    const other = await createTempDatabase();
    const otherPrisma = new PrismaClient({ datasourceUrl: other });
    try {
      migrateDeploy(other);
      await runSeed(prisma, config());
      await runSeed(otherPrisma, config());

      const ids = (rows: UserRow[]) => rows.map((r) => r.id);
      expect(ids(await users(otherPrisma))).toEqual(ids(await users()));
    } finally {
      await otherPrisma.$disconnect();
      await dropTempDatabase(other);
    }
  });

  it("leaves the same rows when run twice", async () => {
    const cfg = config();
    await runSeed(prisma, cfg);
    const first = await users();

    await runSeed(prisma, cfg);

    expect(await users()).toEqual(first);
  });

  it("does not rewrite a hash that still verifies", async () => {
    const cfg = config();
    await runSeed(prisma, cfg);
    const before = await users();

    const outcome = await runSeed(prisma, cfg);

    expect((await users()).map((r) => r.password_hash)).toEqual(
      before.map((r) => r.password_hash),
    );
    expect(outcome.map((o) => o.outcome)).toEqual(["unchanged", "unchanged"]);
  });

  it("recovers the users after the table is emptied", async () => {
    const cfg = config();
    await runSeed(prisma, cfg);
    const first = await users();
    const firstObjectives = await objectives();
    const firstDiary = await diaryKeys();
    await prisma.$executeRaw`DELETE FROM entry`;
    await prisma.$executeRaw`DELETE FROM task`;
    await prisma.$executeRaw`DELETE FROM skill`;
    await prisma.$executeRaw`DELETE FROM objective`;
    await prisma.$executeRaw`DELETE FROM app_user`;

    await runSeed(prisma, cfg);

    expect((await users()).map((r) => [r.id, r.username])).toEqual(
      first.map((r) => [r.id, r.username]),
    );
    const keys = (rows: ObjectiveRow[]) => rows.map((r) => [r.id, r.user_id]);
    expect(keys(await objectives())).toEqual(keys(firstObjectives));
    expect(firstObjectives).toHaveLength(3);
    expect(await diaryKeys()).toEqual(firstDiary);
    expect(firstDiary).not.toHaveLength(0);
  });

  it("stores only an Argon2id hash that verifies the password", async () => {
    const cfg = config();
    await runSeed(prisma, cfg);

    const [demo, demo2] = await users();
    expect(demo.password_hash).toMatch(/^\$argon2id\$/);
    expect(demo.password_hash).not.toContain(cfg.demoPassword);
    expect(await argon2.verify(demo.password_hash, cfg.demoPassword)).toBe(
      true,
    );
    expect(await argon2.verify(demo.password_hash, "not-the-password")).toBe(
      false,
    );
    expect(demo2.password_hash).not.toContain(cfg.demo2Password);
  });

  it("gives each user its own password", async () => {
    const cfg = config();
    await runSeed(prisma, cfg);

    const [demo, demo2] = await users();
    expect(await argon2.verify(demo.password_hash, cfg.demoPassword)).toBe(
      true,
    );
    expect(await argon2.verify(demo.password_hash, cfg.demo2Password)).toBe(
      false,
    );
    expect(await argon2.verify(demo2.password_hash, cfg.demo2Password)).toBe(
      true,
    );
    expect(await argon2.verify(demo2.password_hash, cfg.demoPassword)).toBe(
      false,
    );
  });

  it("applies a rotated password to demo without touching demo2", async () => {
    const cfg = config();
    await runSeed(prisma, cfg);
    const before = await users();

    const rotated = { ...cfg, demoPassword: newPassword() };
    const outcome = await runSeed(prisma, rotated);

    const after = await users();
    expect(
      await argon2.verify(after[0].password_hash, rotated.demoPassword),
    ).toBe(true);
    expect(after[0].password_hash).not.toBe(before[0].password_hash);
    expect(after[1].password_hash).toBe(before[1].password_hash);
    expect(outcome.map((o) => o.outcome)).toEqual(["updated", "unchanged"]);
  });

  describe("objectives", () => {
    const [full, titleOnly, other] = SEED_OBJECTIVES.map((o) => o.id);
    const byId = (rows: ObjectiveRow[], id: string) =>
      rows.find((r) => r.id === id);
    const without = (rows: ObjectiveRow[], id: string) =>
      rows.filter((r) => r.id !== id);

    it("creates two objectives for demo and one for demo2", async () => {
      await runSeed(prisma, config());

      const rows = await objectives();
      expect(rows.map((r) => [r.id, r.user_id])).toEqual(
        expect.arrayContaining([
          [full, SEED_USERS.demo.id],
          [titleOnly, SEED_USERS.demo.id],
          [other, SEED_USERS.demo2.id],
        ]),
      );
      expect(rows).toHaveLength(3);
      expect(rows.every((r) => r.archived_at === null)).toBe(true);
      expect(byId(rows, full)).toMatchObject({
        title: "Reducir el tiempo de respuesta",
        description:
          "Atender antes las incidencias que llegan al equipo y dejar escrita la solución",
        measurement:
          "Mediana de primera respuesta por debajo de 4 horas laborables",
      });
      expect(byId(rows, titleOnly)).toMatchObject({
        title: "Compartir conocimiento con el equipo",
        description: null,
        measurement: null,
      });
      expect(byId(rows, other)).toMatchObject({
        title: "Mejorar la documentación interna",
        description: null,
        measurement: null,
      });
    });

    it("gives the same objective ids in a different database", async () => {
      const url = await createTempDatabase();
      const otherPrisma = new PrismaClient({ datasourceUrl: url });
      try {
        migrateDeploy(url);
        await runSeed(prisma, config());
        await runSeed(otherPrisma, config());

        const ids = (rows: ObjectiveRow[]) => rows.map((r) => r.id);
        expect(ids(await objectives(otherPrisma))).toEqual(
          ids(await objectives()),
        );
        expect(await objectives()).toHaveLength(3);
      } finally {
        await otherPrisma.$disconnect();
        await dropTempDatabase(url);
      }
    });

    it("leaves every column, updated_at included, when run twice", async () => {
      const cfg = config();
      await runSeed(prisma, cfg);
      const first = await objectives();

      await runSeed(prisma, cfg);

      expect(first).toHaveLength(3);
      expect(await objectives()).toEqual(first);
    });

    it("keeps edited and archived objectives as they are", async () => {
      const cfg = config();
      await runSeed(prisma, cfg);
      await prisma.$executeRaw`
        UPDATE objective
        SET title = 'Edited', description = 'Edited', measurement = 'Edited',
            updated_at = '2020-01-01T00:00:00Z'
        WHERE id = ${full}::uuid`;
      await prisma.$executeRaw`
        UPDATE objective
        SET archived_at = '2020-02-01T00:00:00Z',
            updated_at = '2020-02-01T00:00:00Z'
        WHERE id = ${titleOnly}::uuid`;
      const edited = await objectives();

      await runSeed(prisma, cfg);

      expect(await objectives()).toEqual(edited);
      expect(byId(edited, full)?.title).toBe("Edited");
      expect(byId(edited, titleOnly)?.archived_at).toBeInstanceOf(Date);
    });

    it("does not touch an objective it did not create", async () => {
      const cfg = config();
      await runSeed(prisma, cfg);
      await prisma.$executeRaw`
        INSERT INTO objective (user_id, title, updated_at)
        VALUES (${SEED_USERS.demo.id}::uuid, 'Own objective', now())`;
      const before = await objectives();

      await runSeed(prisma, cfg);

      expect(before).toHaveLength(4);
      expect(await objectives()).toEqual(before);
    });

    it("does not reassign a seeded objective owned by another user", async () => {
      const cfg = config();
      await runSeed(prisma, cfg);
      await unlinkTasks(full);
      await prisma.$executeRaw`
        UPDATE objective SET user_id = ${SEED_USERS.demo2.id}::uuid
        WHERE id = ${full}::uuid`;
      const before = await objectives();

      await runSeed(prisma, cfg);

      expect(await objectives()).toEqual(before);
      expect(byId(before, full)?.user_id).toBe(SEED_USERS.demo2.id);
    });

    it("recreates a deleted objective without touching the others", async () => {
      const cfg = config();
      await runSeed(prisma, cfg);
      const before = await objectives();
      await unlinkTasks(full);
      await prisma.$executeRaw`DELETE FROM objective WHERE id = ${full}::uuid`;

      await runSeed(prisma, cfg);

      const after = await objectives();
      expect(without(after, full)).toEqual(without(before, full));
      const initial = (row?: ObjectiveRow) =>
        row && {
          ...row,
          created_at: expect.any(Date),
          updated_at: expect.any(Date),
        };
      expect(byId(after, full)).toEqual(initial(byId(before, full)));
      expect(byId(after, full)).toBeDefined();
      expect(await linkedTasks(full)).toEqual([]);
    });

    it("assigns objectives to the existing demo row, whatever its id", async () => {
      const existingId = randomUUID();
      await prisma.$executeRaw`
        INSERT INTO app_user (id, username, password_hash)
        VALUES (${existingId}::uuid, 'demo', ${await argon2.hash(newPassword())})`;

      await runSeed(prisma, config());

      const demoRows = (await objectives()).filter(
        (r) => r.username === "demo",
      );
      expect(demoRows.map((r) => r.user_id)).toEqual([existingId, existingId]);
    });
  });
});
