import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import { SEED_USERS, runSeed } from "../../prisma/seed";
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

describe("seed", () => {
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  const users = (client: PrismaClient = prisma) =>
    client.$queryRaw<UserRow[]>`
      SELECT id::text AS id, username, password_hash, created_at
      FROM app_user ORDER BY username`;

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
    await prisma.$executeRaw`DELETE FROM app_user`;

    await runSeed(prisma, cfg);

    expect((await users()).map((r) => [r.id, r.username])).toEqual(
      first.map((r) => [r.id, r.username]),
    );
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
});
