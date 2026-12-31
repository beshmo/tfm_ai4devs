import { PrismaClient } from "@prisma/client";
import { TaskListSchema, type Task } from "@diario/shared/contracts";
import { SEED_TASKS } from "../../../prisma/seed";
import { byCodeUnit } from "../../support/by-code-unit";
import {
  createIsolationContext,
  expectUnchanged,
  type IsolationContext,
  type UserClient,
} from "../support/isolation";

type Username = "demo" | "demo2";

describe("isolation between demo and demo2: tasks", () => {
  let ctx: IsolationContext;
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  // The app runs on the real clock: today in UTC is always within the margin.
  const today = () => new Date().toISOString().slice(0, 10);

  const list = (user: UserClient, path = "/api/tasks") => user.get(path);
  const tasksOf = async (user: UserClient): Promise<Task[]> => {
    const res = await list(user);
    expect(res.status).toBe(200);
    expect(TaskListSchema.safeParse(res.body).success).toBe(true);
    return res.body.items;
  };
  const sortedTitles = (tasks: { title: string }[]) =>
    tasks.map((task) => task.title).sort(byCodeUnit);
  const seedTitles = (owner: Username) =>
    sortedTitles(SEED_TASKS.filter((task) => task.owner === owner));
  const taskOf = (userId: string, number: number) =>
    prisma.task.findUniqueOrThrow({
      where: { userId_number: { userId, number } },
    });
  const addEntry = (userId: string, date: string, ...taskIds: string[]) =>
    prisma.entry.create({
      data: {
        userId,
        entryDate: new Date(date),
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

  beforeEach(async () => {
    ctx = await createIsolationContext();
    // The seed gives `demo2` no skill: one of its own, to look for in `demo`.
    const userId = ctx.ids.demo2.id;
    const { id: taskId } = await taskOf(userId, 1);
    const skill = await prisma.skill.create({
      data: { userId, name: "Foreign skill", nameKey: "foreign skill" },
    });
    await prisma.taskSkill.create({
      data: { taskId, skillId: skill.id, userId, position: 0 },
    });
  });
  afterEach(async () => {
    await ctx.close();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it.each([
    ["demo", "demo2"],
    ["demo2", "demo"],
  ] as const)(
    "lists to %s only its own tasks, even naming %s",
    async (user, another) => {
      const otherId = ctx.ids[another].id;
      const foreignObjectives = await prisma.objective.findMany({
        where: { userId: otherId },
      });
      const foreignSkills = await prisma.skill.findMany({
        where: { userId: otherId },
      });
      const foreign = [
        ...seedTitles(another),
        ...foreignObjectives.map((objective) => objective.title),
        ...foreignSkills.map((skill) => skill.name),
      ];
      expect(foreignSkills.length).toBeGreaterThan(0);

      const responses = [
        await list(ctx.as[user]),
        await list(ctx.as[user], `/api/tasks?userId=${otherId}`),
        await list(ctx.as[user])
          .set("X-User-Id", otherId)
          .set("X-Username", another),
      ];

      for (const res of responses) {
        expect(res.status).toBe(200);
        expect(sortedTitles(res.body.items)).toEqual(seedTitles(user));
        const body = JSON.stringify(res.body);
        for (const text of foreign) expect(body).not.toContain(text);
      }
    },
  );

  it("changes only the owner's list when an entry mentions its task", async () => {
    const userId = ctx.ids.demo2.id;
    const { id, title } = await taskOf(userId, 1);
    const demoBefore = await tasksOf(ctx.as.demo);
    const find = (tasks: Task[]) => tasks.find((t) => t.title === title)!;
    const before = find(await tasksOf(ctx.as.demo2));

    await addEntry(userId, "2026-03-30", id);

    expect(await tasksOf(ctx.as.demo)).toEqual(demoBefore);
    expect(find(await tasksOf(ctx.as.demo2))).toEqual({
      ...before,
      lastActivityOn: "2026-03-30",
      entryCount: before.entryCount + 1,
    });
  });

  it.each([
    ["demo", "demo2"],
    ["demo2", "demo"],
  ] as const)(
    "keeps the list of %2$s when %1$s edits an objective of one of its tasks",
    async (actor, owner) => {
      const { objectiveId } = await prisma.task.findFirstOrThrow({
        where: { userId: ctx.ids[owner].id, objectiveId: { not: null } },
      });

      await expectUnchanged(
        () => list(ctx.as[owner]),
        () =>
          ctx.as[actor]
            .patch(`/api/objectives/${objectiveId}`)
            .set("X-Client-Date", today())
            .send({ title: "Taken" }),
        { expectForeignNotFound: true },
      );
    },
  );

  it("gives the examples of criteria 2 to 6 in one list", async () => {
    const userId = ctx.ids.demo.id;
    // Numbers the seed leaves free.
    const ids = new Map<number, string>();
    for (const number of [101, 102, 103, 105, 108, 109, 110]) {
      const task = await prisma.task.create({
        data: { userId, number, title: `Example ${number}` },
      });
      ids.set(number, task.id);
    }
    const entry = (date: string, ...numbers: number[]) =>
      addEntry(userId, date, ...numbers.map((n) => ids.get(n)!));
    await entry("2026-03-22", 103);
    await entry("2026-03-18", 101);
    await entry("2026-03-20", 102);
    await entry("2026-03-01", 103);
    await entry("2026-03-15", 109, 105);

    const examples = (await tasksOf(ctx.as.demo)).filter((task) =>
      task.title.startsWith("Example "),
    );

    expect(
      examples.map((t) => [t.code, t.lastActivityOn, t.entryCount]),
    ).toEqual([
      ["T-103", "2026-03-22", 2],
      ["T-102", "2026-03-20", 1],
      ["T-101", "2026-03-18", 1],
      ["T-105", "2026-03-15", 1],
      ["T-109", "2026-03-15", 1],
      ["T-108", null, 0],
      ["T-110", null, 0],
    ]);
  });
});
