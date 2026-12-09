import { randomBytes } from "node:crypto";
import { randomUUID } from "node:crypto";
import { SEED_USERS, runSeed } from "../../prisma/seed";
import { PrismaService } from "../../src/infrastructure/persistence/prisma.service";
import { PrismaUserRepository } from "../../src/infrastructure/persistence/prisma-user.repository";
import { resetDatabase } from "./database";

// Passwords are generated per run: no password literal lives in the repository.
const newPassword = () => randomBytes(18).toString("base64url");

describe("PrismaUserRepository", () => {
  const prisma = new PrismaService(process.env.TEST_DATABASE_URL);
  const repository = new PrismaUserRepository(prisma);

  beforeEach(async () => {
    await resetDatabase();
    await runSeed(prisma, {
      demoPassword: newPassword(),
      demo2Password: newPassword(),
    });
  });
  afterAll(() => prisma.$disconnect());

  it("finds a user by username with id, username and password hash", async () => {
    const user = await repository.findByUsername("demo");

    expect(user).toEqual({
      id: SEED_USERS.demo.id,
      username: "demo",
      passwordHash: expect.stringMatching(/^\$argon2id\$/),
    });
  });

  it("returns null for an unknown username", async () => {
    expect(await repository.findByUsername("nobody")).toBeNull();
  });

  it("matches the username exactly, including capitalisation", async () => {
    expect(await repository.findByUsername("Demo")).toBeNull();
  });

  it("finds a user by id", async () => {
    const user = await repository.findById(SEED_USERS.demo.id);

    expect(user?.username).toBe("demo");
  });

  it("returns null for an unknown id", async () => {
    expect(await repository.findById(randomUUID())).toBeNull();
  });

  it("returns null for an identifier that is not a UUID", async () => {
    expect(await repository.findById("not-a-uuid")).toBeNull();
  });
});
