import { randomUUID } from "node:crypto";
import { PrismaClient, type TaskStatus } from "@prisma/client";
import { PrismaObjectiveRepository } from "../../src/infrastructure/persistence/prisma-objective.repository";
import { PrismaService } from "../../src/infrastructure/persistence/prisma.service";
import { byCodeUnit } from "../support/by-code-unit";
import { resetDatabase } from "./database";

const NO_COUNTS = { tasks: 0, completed: 0, achievements: 0 };
const PAST = new Date("2026-01-01T00:00:00.000Z");
const EMOJI = "\u{1F600}";

describe("PrismaObjectiveRepository", () => {
  const prisma = new PrismaService(process.env.TEST_DATABASE_URL);
  const repository = new PrismaObjectiveRepository(prisma);
  let owner: string;
  let other: string;

  const createUser = async (username: string) =>
    (await prisma.appUser.create({ data: { username, passwordHash: "h" } })).id;
  const row = (id: string) =>
    prisma.objective.findUniqueOrThrow({ where: { id } });
  /** An objective with all its texts whose timestamps are in the past. */
  const existing = async (archivedAt: Date | null = null) =>
    (
      await prisma.objective.create({
        data: {
          userId: owner,
          title: "Title",
          description: "Description",
          measurement: "Measurement",
          archivedAt,
          createdAt: PAST,
          updatedAt: PAST,
        },
      })
    ).id;

  let taskNumber = 0;
  const objectiveOf = async (userId: string, createdAt = PAST, id?: string) =>
    (
      await prisma.objective.create({
        data: { id, userId, title: "Title", createdAt, updatedAt: createdAt },
      })
    ).id;
  /** A task, with one entry of the owner per date in `entryDates`. */
  const addTask = async (
    userId: string,
    objectiveId: string | null,
    status: TaskStatus = "IN_PROGRESS",
    isAchievement = false,
    entryDates: string[] = [],
  ) => {
    const task = await prisma.task.create({
      data: {
        userId,
        number: ++taskNumber,
        title: "Task",
        status,
        completedOn: status === "COMPLETED" ? PAST : null,
        objectiveId,
        isAchievement,
      },
    });
    for (const date of entryDates) {
      const entryDate = new Date(date);
      const entry = await prisma.entry.upsert({
        where: { userId_entryDate: { userId, entryDate } },
        create: { userId, entryDate },
        update: {},
      });
      await prisma.entryItem.create({
        data: {
          entryId: entry.id,
          taskId: task.id,
          userId,
          position: taskNumber,
          status,
        },
      });
    }
  };
  /** T-001, T-002 and T-003 of acceptance criterion 5. */
  const addExampleTasks = async (objectiveId: string) => {
    await addTask(owner, objectiveId, "COMPLETED", true);
    await addTask(owner, objectiveId, "IN_PROGRESS", true);
    await addTask(owner, objectiveId, "PAUSED", false);
  };
  const EXAMPLE_COUNTS = { tasks: 3, completed: 1, achievements: 2 };
  const countsById = async (userId: string) =>
    Object.fromEntries(
      (await repository.list(userId)).map((o) => [o.id, o.counts]),
    );

  /** A repository over its own client, which records the SQL it sends. */
  const recordingRepository = () => {
    const client = new PrismaClient({
      datasourceUrl: process.env.TEST_DATABASE_URL,
      log: [{ emit: "event", level: "query" }],
    });
    const queries: string[] = [];
    client.$on("query", (event) => queries.push(event.query));
    return {
      client,
      queries,
      repository: new PrismaObjectiveRepository(
        client as unknown as PrismaService,
      ),
    };
  };

  beforeEach(async () => {
    await resetDatabase();
    owner = await createUser("alice");
    other = await createUser("bob");
  });
  afterAll(() => prisma.$disconnect());

  describe("create", () => {
    it("stores a complete objective of the user", async () => {
      const data = {
        title: "Title",
        description: "Line one\nline two",
        measurement: "Measurement",
      };

      const objective = await repository.create(owner, data);

      expect(objective).toStrictEqual({
        id: expect.any(String),
        ...data,
        archived: false,
        counts: NO_COUNTS,
      });
      expect(await row(objective.id)).toMatchObject({
        userId: owner,
        ...data,
        archivedAt: null,
      });
    });

    it("stores an objective with only a title", async () => {
      const objective = await repository.create(owner, {
        title: "Title",
        description: null,
        measurement: null,
      });

      expect(await row(objective.id)).toMatchObject({
        description: null,
        measurement: null,
      });
    });

    it("does not query the tasks to answer three zeros", async () => {
      const { client, queries, repository: recorded } = recordingRepository();

      try {
        const objective = await recorded.create(owner, {
          title: "Title",
          description: null,
          measurement: null,
        });

        expect(objective.counts).toEqual(NO_COUNTS);
        // The insert proves that the queries are being recorded.
        expect(queries).toContainEqual(
          expect.stringContaining('INSERT INTO "public"."objective"'),
        );
        expect(queries).not.toContainEqual(
          expect.stringContaining('"public"."task"'),
        );
      } finally {
        await client.$disconnect();
      }
    });

    it("keeps whole the longest texts, counted in code points", async () => {
      const data = {
        title: EMOJI.repeat(200),
        description: EMOJI.repeat(2000),
        measurement: "a".repeat(2000),
      };

      const objective = await repository.create(owner, data);

      expect(objective).toMatchObject(data);
      expect(await row(objective.id)).toMatchObject(data);
    });
  });

  describe("update", () => {
    it("changes only the given fields and renews updated_at", async () => {
      const id = await existing();

      const objective = await repository.update(owner, id, { title: "New" });

      expect(objective).toStrictEqual({
        id,
        title: "New",
        description: "Description",
        measurement: "Measurement",
        archived: false,
        counts: NO_COUNTS,
      });
      const stored = await row(id);
      expect(stored.title).toBe("New");
      expect(stored.createdAt).toEqual(PAST);
      expect(stored.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
    });

    it("clears a text with null", async () => {
      const id = await existing();

      const objective = await repository.update(owner, id, {
        description: null,
      });

      expect(objective).toMatchObject({
        title: "Title",
        description: null,
        measurement: "Measurement",
      });
      expect((await row(id)).description).toBeNull();
    });

    it("edits an archived objective, which stays archived", async () => {
      const id = await existing(PAST);

      const objective = await repository.update(owner, id, { title: "New" });

      expect(objective).toMatchObject({ title: "New", archived: true });
      expect((await row(id)).archivedAt).toEqual(PAST);
    });

    it("returns null for a foreign objective and leaves every column", async () => {
      const id = await existing();
      const before = await row(id);

      const result = await repository.update(other, id, {
        title: "Taken",
        description: null,
      });

      expect(result).toBeNull();
      expect(await row(id)).toStrictEqual(before);
    });

    it("returns null for a missing objective", async () => {
      expect(
        await repository.update(owner, randomUUID(), { title: "New" }),
      ).toBeNull();
    });
  });

  describe("list", () => {
    const at = (day: number) => new Date(Date.UTC(2026, 0, day));

    it("returns active and archived objectives, the oldest first", async () => {
      const newest = await objectiveOf(owner, at(3));
      const oldest = await objectiveOf(owner, at(1));
      const archived = await existing(at(2));
      await prisma.objective.update({
        where: { id: archived },
        data: { createdAt: at(2) },
      });

      const objectives = await repository.list(owner);

      expect(objectives.map((o) => [o.id, o.archived])).toEqual([
        [oldest, false],
        [archived, true],
        [newest, false],
      ]);
      expect(objectives[1]).toStrictEqual({
        id: archived,
        title: "Title",
        description: "Description",
        measurement: "Measurement",
        archived: true,
        counts: NO_COUNTS,
      });
    });

    it("orders by id the objectives created at the same instant", async () => {
      const ids = [3, 1, 4, 2].map(
        (n) => `00000000-0000-4000-8000-00000000000${n}`,
      );
      for (const id of ids) await objectiveOf(owner, PAST, id);

      const first = await repository.list(owner);
      const second = await repository.list(owner);

      expect(first.map((o) => o.id)).toEqual([...ids].sort(byCodeUnit));
      expect(second).toStrictEqual(first);
    });

    it("returns an empty list without objectives", async () => {
      expect(await repository.list(owner)).toEqual([]);
    });

    it("leaves out the objectives of the other user", async () => {
      const own = await objectiveOf(owner);
      await objectiveOf(other);

      const objectives = await repository.list(owner);

      expect(objectives.map((o) => o.id)).toEqual([own]);
    });

    it("sends the same number of queries for one and for several objectives", async () => {
      const { client, queries, repository: counted } = recordingRepository();
      const queriesOfList = async (objectives: number) => {
        queries.length = 0;
        expect(await counted.list(owner)).toHaveLength(objectives);
        return queries.length;
      };

      try {
        await addExampleTasks(await objectiveOf(owner));
        const one = await queriesOfList(1);
        await addExampleTasks(await objectiveOf(owner));
        await addExampleTasks(await objectiveOf(owner));
        const several = await queriesOfList(3);

        expect([one, several]).toEqual([2, 2]);
      } finally {
        await client.$disconnect();
      }
    });
  });

  describe("counters", () => {
    it("counts tasks, completed ones and achievements", async () => {
      const id = await objectiveOf(owner);
      await addExampleTasks(id);

      expect(await countsById(owner)).toEqual({ [id]: EXAMPLE_COUNTS });
    });

    it("counts each task once, whatever its entries and their dates", async () => {
      const id = await objectiveOf(owner);
      await addTask(owner, id);
      await addTask(owner, id, "COMPLETED", true, ["2001-02-03"]);
      await addTask(owner, id, "IN_PROGRESS", false, [
        "2001-02-03",
        "2026-06-15",
        "2040-12-31",
      ]);

      expect(await countsById(owner)).toEqual({
        [id]: { tasks: 3, completed: 1, achievements: 1 },
      });
    });

    it("counts in each objective only its own tasks", async () => {
      const first = await objectiveOf(owner);
      const second = await objectiveOf(owner);
      const empty = await objectiveOf(owner);
      await addExampleTasks(first);
      await addTask(owner, second, "COMPLETED");
      await addTask(owner, null, "COMPLETED", true);

      expect(await countsById(owner)).toEqual({
        [first]: EXAMPLE_COUNTS,
        [second]: { tasks: 1, completed: 1, achievements: 0 },
        [empty]: NO_COUNTS,
      });
    });

    it("is not changed by the tasks of the other user", async () => {
      const own = await objectiveOf(owner);
      const foreign = await objectiveOf(other);
      await addExampleTasks(own);
      await addTask(other, foreign, "COMPLETED", true);
      await addTask(other, null, "COMPLETED", true);

      expect(await countsById(owner)).toEqual({ [own]: EXAMPLE_COUNTS });
    });

    it("gives in the answer of an update the same as in the list", async () => {
      const id = await objectiveOf(owner);
      await addExampleTasks(id);
      await addTask(owner, await objectiveOf(owner), "COMPLETED", true);

      const updated = await repository.update(owner, id, { title: "New" });

      expect(updated?.counts).toEqual(EXAMPLE_COUNTS);
      expect((await countsById(owner))[id]).toEqual(updated?.counts);
    });
  });
});
