import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import { runSeed } from "../../prisma/seed";
import { Argon2PasswordHasher } from "../../src/infrastructure/auth/argon2-password-hasher";
import { resetDatabase } from "./database";

const newPassword = () => randomBytes(18).toString("base64url");

describe("Argon2PasswordHasher", () => {
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  const demoPassword = newPassword();

  beforeAll(async () => {
    await resetDatabase();
    await runSeed(prisma, {
      demoPassword,
      demo2Password: newPassword(),
    });
  });
  afterAll(() => prisma.$disconnect());

  const seededHash = async () =>
    (await prisma.appUser.findUniqueOrThrow({ where: { username: "demo" } }))
      .passwordHash;

  it("verifies the hash the seed leaves for demo", async () => {
    const hasher = new Argon2PasswordHasher();

    expect(await hasher.verify(demoPassword, await seededHash())).toBe(true);
  });

  it("rejects another password", async () => {
    const hasher = new Argon2PasswordHasher();

    expect(await hasher.verify(newPassword(), await seededHash())).toBe(false);
  });

  it("rejects without a hash but still runs a real Argon2id verification", async () => {
    const verify = jest.fn(argon2.verify);
    const hasher = new Argon2PasswordHasher(verify);
    await hasher.init();

    expect(await hasher.verify(newPassword(), null)).toBe(false);

    expect(verify).toHaveBeenCalledTimes(1);
    expect(verify.mock.calls[0][0]).toMatch(/^\$argon2id\$/);
  });
});
