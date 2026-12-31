import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { Prisma, PrismaClient, TaskStatus } from "@prisma/client";
import { TASK_STATUSES } from "@diario/shared/kernel";
import type { TaskWithActivity } from "../../src/domain/task/task-with-activity";
import { PrismaTaskRepository } from "../../src/infrastructure/persistence/prisma-task.repository";
import { PrismaService } from "../../src/infrastructure/persistence/prisma.service";
import { byCodeUnit } from "../support/by-code-unit";
import { resetDatabase } from "./database";

const day = (date: string) => new Date(date);

/** Value objects as text, sorted by code: the port guarantees no order. */
const plain = (tasks: TaskWithActivity[]) =>
  tasks
    .map((task) => ({
      ...task,
      code: task.code.toString(),
      completedOn: task.completedOn?.toString() ?? null,
      lastActivityOn: task.lastActivityOn?.toString() ?? null,
    }))
    .sort((a, b) => byCodeUnit(a.code, b.code));

describe("PrismaTaskRepository", () => {
  const prisma = new PrismaService(process.env.TEST_DATABASE_URL);
  const repository = new PrismaTaskRepository(prisma);
  let owner: string;
  let other: string;

  const createUser = async (username: string) =>
    (await prisma.appUser.create({ data: { username, passwordHash: "h" } })).id;
  const createObjective = async (
    userId: string,
    title: string,
    archivedAt: Date | null = null,
  ) =>
    (await prisma.objective.create({ data: { userId, title, archivedAt } })).id;
  const createTask = async (
    userId: string,
    number: number,
    data: Partial<Prisma.TaskUncheckedCreateInput> = {},
  ) =>
    (
      await prisma.task.create({
        data: { title: `Task ${number}`, ...data, userId, number },
      })
    ).id;
  const addSkill = async (
    userId: string,
    taskId: string,
    name: string,
    position: number,
    id: string = randomUUID(),
  ) => {
    await prisma.skill.create({
      data: { id, userId, name, nameKey: name.toLowerCase() },
    });
    await prisma.taskSkill.create({
      data: { taskId, skillId: id, userId, position },
    });
  };
  const addEntry = async (userId: string, date: string, ...taskIds: string[]) =>
    prisma.entry.create({
      data: {
        userId,
        entryDate: day(date),
        items: {
          createMany: {
            data: taskIds.map((taskId, position) => ({
              taskId,
              position,
              status: "IN_PROGRESS" as const,
            })),
          },
        },
      },
    });
  const listed = async (userId: string) => plain(await repository.list(userId));

  beforeEach(async () => {
    await resetDatabase();
    owner = await createUser("owner");
    other = await createUser("other");
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("gives every field of a complete task and of a minimal one", async () => {
    const objectiveId = await createObjective(owner, "Objective");
    const complete = await createTask(owner, 1, {
      title: "Complete \u{1F600}",
      status: "COMPLETED",
      completedOn: day("2026-02-10"),
      isAchievement: true,
      objectiveId,
      outcome: "Outcome\nin two lines",
      evidence: "https://example.com/report",
    });
    await addSkill(owner, complete, "PostgreSQL", 0);
    await createTask(owner, 2);

    expect(await listed(owner)).toStrictEqual([
      {
        code: "T-001",
        title: "Complete \u{1F600}",
        status: "COMPLETED",
        completedOn: "2026-02-10",
        isAchievement: true,
        objective: { id: objectiveId, title: "Objective", archived: false },
        skills: ["PostgreSQL"],
        outcome: "Outcome\nin two lines",
        evidence: "https://example.com/report",
        lastActivityOn: null,
        entryCount: 0,
      },
      {
        code: "T-002",
        title: "Task 2",
        status: "IN_PROGRESS",
        completedOn: null,
        isAchievement: false,
        objective: null,
        skills: [],
        outcome: null,
        evidence: null,
        lastActivityOn: null,
        entryCount: 0,
      },
    ]);
  });

  it("keeps an archived objective", async () => {
    const objectiveId = await createObjective(owner, "Old", new Date());
    await createTask(owner, 1, { objectiveId });

    expect((await listed(owner))[0].objective).toStrictEqual({
      id: objectiveId,
      title: "Old",
      archived: true,
    });
  });

  it("orders the skills by position, not by name or saving order", async () => {
    const task = await createTask(owner, 1);
    const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
    // Name, id and saving order all put "Automatización" first.
    await addSkill(owner, task, "Automatización", 1, id(1));
    await addSkill(owner, task, "PostgreSQL", 0, id(2));

    expect((await listed(owner))[0].skills).toEqual([
      "PostgreSQL",
      "Automatización",
    ]);
  });

  it("orders skills with the same position always the same way", async () => {
    const task = await createTask(owner, 1);
    const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
    await addSkill(owner, task, "Third", 0, id(3));
    await addSkill(owner, task, "First", 0, id(1));
    await addSkill(owner, task, "Second", 0, id(2));

    for (let read = 0; read < 3; read++) {
      expect((await listed(owner))[0].skills).toEqual([
        "First",
        "Second",
        "Third",
      ]);
    }
  });

  it("derives the last activity and the entry count from the entries", async () => {
    const two = await createTask(owner, 1);
    const one = await createTask(owner, 2);
    await createTask(owner, 3);
    // The most recent entry is saved neither first nor last.
    await addEntry(owner, "2026-03-01", two);
    await addEntry(owner, "2026-03-22", two, one);
    await addEntry(owner, "2026-03-10", two);

    expect(
      (await listed(owner)).map((t) => [
        t.code,
        t.lastActivityOn,
        t.entryCount,
      ]),
    ).toEqual([
      ["T-001", "2026-03-22", 3],
      ["T-002", "2026-03-22", 1],
      ["T-003", null, 0],
    ]);
  });

  it("reads the date columns as the same day west of UTC", async () => {
    const task = await createTask(owner, 1, {
      status: "COMPLETED",
      completedOn: day("2026-01-01"),
    });
    await addEntry(owner, "2026-03-01", task);
    // A child process: the time zone of this one is already fixed.
    const script = `
      const { PrismaService } = require("./src/infrastructure/persistence/prisma.service");
      const { PrismaTaskRepository } = require("./src/infrastructure/persistence/prisma-task.repository");
      const prisma = new PrismaService(process.env.TEST_DATABASE_URL);
      new PrismaTaskRepository(prisma)
        .list(${JSON.stringify(owner)})
        .then(([task]) => process.stdout.write(JSON.stringify({
          westOfUtc: new Date(0).getTimezoneOffset() > 0,
          completedOn: String(task.completedOn),
          lastActivityOn: String(task.lastActivityOn),
        })))
        .finally(() => prisma.$disconnect());
    `;

    const run = spawnSync(
      process.execPath,
      ["--require", "tsx/cjs", "-e", script],
      {
        cwd: path.resolve(__dirname, "../.."),
        env: { ...process.env, TZ: "America/Los_Angeles" },
        encoding: "utf8",
        timeout: 20_000,
      },
    );

    expect(run.stderr).toBe("");
    expect(JSON.parse(run.stdout)).toEqual({
      westOfUtc: true,
      completedOn: "2026-01-01",
      lastActivityOn: "2026-03-01",
    });
  });

  it("returns an empty list to a user without tasks", async () => {
    await createTask(other, 1);

    expect(await repository.list(owner)).toEqual([]);
  });

  it("ignores the tasks and entries of another user", async () => {
    const own = await createTask(owner, 1, { title: "Own" });
    await addEntry(owner, "2026-03-01", own);
    const before = await listed(owner);

    const foreignObjective = await createObjective(other, "Foreign");
    const foreign = await createTask(other, 1, {
      title: "Foreign",
      objectiveId: foreignObjective,
    });
    await addSkill(other, foreign, "Foreign", 0);
    await addEntry(other, "2026-03-01", foreign);
    await addEntry(other, "2026-03-30", foreign);

    expect(await listed(owner)).toStrictEqual(before);
    expect(before).toMatchObject([
      { title: "Own", lastActivityOn: "2026-03-01", entryCount: 1 },
    ]);
  });

  it("uses the same number of queries, six at most, for one task or several", async () => {
    const queries: string[] = [];
    const client = new PrismaClient({
      datasourceUrl: process.env.TEST_DATABASE_URL,
      log: [{ emit: "event", level: "query" }],
    });
    client.$on("query", (event) => queries.push(event.query));
    const counted = new PrismaTaskRepository(
      client as unknown as PrismaService,
    );
    /** A task with objective, skills and entries: every relation is present. */
    const addFullTask = async (number: number) => {
      const objectiveId = await createObjective(owner, `Objective ${number}`);
      const task = await createTask(owner, number, { objectiveId });
      await addSkill(owner, task, `Skill ${number}a`, 0);
      await addSkill(owner, task, `Skill ${number}b`, 1);
      await addEntry(owner, `2026-03-0${number}`, task);
      await addEntry(owner, `2026-04-0${number}`, task);
    };
    const queriesOfList = async () => {
      queries.length = 0;
      await counted.list(owner);
      // The events arrive in order: once this one is in, so are the previous.
      await client.$queryRaw`SELECT 1 AS sentinel`;
      while (!queries.some((query) => query.includes("sentinel"))) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      return queries.length - 1;
    };

    try {
      await addFullTask(1);
      const withOne = await queriesOfList();
      for (const number of [2, 3, 4, 5]) await addFullTask(number);
      const withFive = await queriesOfList();

      expect(withFive).toBe(withOne);
      expect(withOne).toBeLessThanOrEqual(6);
      expect(withOne).toBeGreaterThan(0);
    } finally {
      await client.$disconnect();
    }
  });

  it("has in the database exactly the shared task statuses", () => {
    expect(Object.values(TaskStatus)).toEqual([...TASK_STATUSES]);
  });
});
