import { randomUUID } from "node:crypto";
import { PrismaObjectiveRepository } from "../../src/infrastructure/persistence/prisma-objective.repository";
import { PrismaService } from "../../src/infrastructure/persistence/prisma.service";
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
});
