import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { byCodeUnit } from "../../support/by-code-unit";
import {
  createIsolationContext,
  expectNotFound,
  expectUnchanged,
  type IsolationContext,
  type UserClient,
} from "../support/isolation";

describe("isolation between demo and demo2: objectives", () => {
  let ctx: IsolationContext;
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  // The app runs on the real clock: today in UTC is always within the margin.
  const today = () => new Date().toISOString().slice(0, 10);

  const create = (user: UserClient, path = "/api/objectives") =>
    user.post(path).set("X-Client-Date", today());
  const edit = (user: UserClient, id: string) =>
    user.patch(`/api/objectives/${id}`).set("X-Client-Date", today());

  const rowsOf = (userId: string) =>
    prisma.objective.findMany({ where: { userId }, orderBy: { id: "asc" } });
  const row = (id: string) =>
    prisma.objective.findUniqueOrThrow({ where: { id } });
  const total = () => prisma.objective.count();
  const ownObjective = async (userId: string) => (await rowsOf(userId))[0].id;
  const list = (user: UserClient, path = "/api/objectives") => user.get(path);
  const listedIds = (body: { items: { id: string }[] }) =>
    body.items.map((item) => item.id).sort(byCodeUnit);
  /** T-001, T-002 and T-003 of criterion 5, with numbers the seed leaves free. */
  const addExampleTasks = (userId: string, objectiveId: string) =>
    prisma.task.createMany({
      data: [
        {
          number: 101,
          status: "COMPLETED" as const,
          completedOn: new Date("2026-01-01"),
          isAchievement: true,
        },
        { number: 102, status: "IN_PROGRESS" as const, isAchievement: true },
        { number: 103, status: "PAUSED" as const, isAchievement: false },
      ].map((task) => ({ ...task, userId, objectiveId, title: "Task" })),
    });

  beforeEach(async () => {
    ctx = await createIsolationContext();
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
    "answers %s editing an objective of %s like a missing one, changing nothing",
    async (actor, owner) => {
      const id = await ownObjective(ctx.ids[owner].id);
      const before = await row(id);
      const changes = { title: "Taken", description: null };

      const foreign = await edit(ctx.as[actor], id).send(changes);
      const missing = await edit(ctx.as[actor], randomUUID()).send(changes);
      await expectUnchanged(
        () => list(ctx.as[owner]),
        () => edit(ctx.as[actor], id).send(changes),
        { expectForeignNotFound: true },
      );

      expectNotFound(foreign);
      expect({ status: missing.status, body: missing.body }).toEqual({
        status: foreign.status,
        body: foreign.body,
      });
      expect(await row(id)).toStrictEqual(before);
    },
  );

  it.each([
    ["demo", "demo2"],
    ["demo2", "demo"],
  ] as const)(
    "lists to %s only its own objectives, even naming %s",
    async (user, another) => {
      const otherId = ctx.ids[another].id;
      const own = (await rowsOf(ctx.ids[user].id)).map((o) => o.id);

      const responses = [
        await list(ctx.as[user]),
        await list(ctx.as[user], `/api/objectives?userId=${otherId}`),
        await list(ctx.as[user])
          .set("X-User-Id", otherId)
          .set("X-Username", another),
      ];

      for (const res of responses) {
        expect(res.status).toBe(200);
        expect(listedIds(res.body)).toEqual(own);
      }
    },
  );

  it("changes only the owner's list when tasks are added to an objective", async () => {
    const id = await ownObjective(ctx.ids.demo2.id);
    const demoBefore = await list(ctx.as.demo);
    const demo2Before = await list(ctx.as.demo2);

    await addExampleTasks(ctx.ids.demo2.id, id);

    const demoAfter = await list(ctx.as.demo);
    const demo2After = await list(ctx.as.demo2);
    expect([demoAfter.status, demo2After.status]).toEqual([200, 200]);
    expect(demoAfter.body).toEqual(demoBefore.body);
    const countsOf = (res: typeof demo2After) =>
      res.body.items.find((o: { id: string }) => o.id === id).counts;
    const before = countsOf(demo2Before);
    expect(countsOf(demo2After)).toEqual({
      tasks: before.tasks + 3,
      completed: before.completed + 1,
      achievements: before.achievements + 2,
    });
  });

  it("gives the counters of criterion 5 in the list and in the edition", async () => {
    const created = await create(ctx.as.demo).send({ title: "Counted" });
    const { id } = created.body as { id: string };
    await addExampleTasks(ctx.ids.demo.id, id);
    const counts = { tasks: 3, completed: 1, achievements: 2 };

    const listed = await list(ctx.as.demo);
    const edited = await edit(ctx.as.demo, id).send({ title: "Renamed" });

    expect(listed.status).toBe(200);
    expect(
      listed.body.items.find((o: { id: string }) => o.id === id).counts,
    ).toEqual(counts);
    expect(edited.status).toBe(200);
    expect(edited.body.counts).toEqual(counts);
  });

  it("creates for the session user whatever the query and headers say", async () => {
    const foreignId = ctx.ids.demo2.id;
    const before = await rowsOf(foreignId);

    const res = await create(ctx.as.demo, `/api/objectives?userId=${foreignId}`)
      .set("X-User-Id", foreignId)
      .set("X-Username", "demo2")
      .send({ title: "Mine" });

    expect(res.status).toBe(201);
    expect((await row(res.body.id)).userId).toBe(ctx.ids.demo.id);
    expect(await rowsOf(foreignId)).toStrictEqual(before);
  });

  it.each([
    ["a blank title", { title: " \n " }, true, "VALIDATION_FAILED"],
    ["a missing client date", { title: "Valid" }, false, "CLIENT_DATE_INVALID"],
  ])("saves nothing with %s", async (_case, body, withDate, code) => {
    const count = await total();
    const id = await ownObjective(ctx.ids.demo.id);
    const before = await row(id);

    const post = ctx.as.demo.post("/api/objectives");
    const patch = ctx.as.demo.patch(`/api/objectives/${id}`);
    if (withDate) {
      post.set("X-Client-Date", today());
      patch.set("X-Client-Date", today());
    }
    for (const res of [await post.send(body), await patch.send(body)]) {
      expect(res.status).toBe(400);
      expect(res.body.code).toBe(code);
    }

    expect(await total()).toBe(count);
    expect(await row(id)).toStrictEqual(before);
  });

  it("creates and edits an objective from end to end", async () => {
    const created = await create(ctx.as.demo).send({
      title: "  Learn \u{1F600} ",
      description: "",
    });

    expect(created.status).toBe(201);
    const { id } = created.body as { id: string };
    expect(created.headers.location).toBe(`/api/objectives/${id}`);
    expect(created.body).toEqual({
      id,
      title: "Learn \u{1F600}",
      description: null,
      measurement: null,
      archived: false,
      counts: { tasks: 0, completed: 0, achievements: 0 },
    });

    const edited = await edit(ctx.as.demo, id).send({
      description: "Line one\nline two",
      measurement: "Done",
    });

    expect(edited.status).toBe(200);
    expect(edited.body).toEqual({
      ...created.body,
      description: "Line one\nline two",
      measurement: "Done",
    });
    expect(await row(id)).toMatchObject({
      userId: ctx.ids.demo.id,
      title: "Learn \u{1F600}",
      description: "Line one\nline two",
      measurement: "Done",
    });
  });
});
