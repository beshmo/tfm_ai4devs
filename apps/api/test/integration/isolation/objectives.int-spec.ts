import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import {
  createIsolationContext,
  expectNotFound,
  type IsolationContext,
  type UserClient,
} from "../support/isolation";

// There is no reading of objectives yet, so `expectUnchanged` cannot be used: the
// whole row is read with Prisma instead. E5-1.3 adds it over `GET /api/objectives`.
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

      expectNotFound(foreign);
      expect({ status: missing.status, body: missing.body }).toEqual({
        status: foreign.status,
        body: foreign.body,
      });
      expect(await row(id)).toStrictEqual(before);
    },
  );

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
