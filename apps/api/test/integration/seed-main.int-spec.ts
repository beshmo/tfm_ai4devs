import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { resetDatabase } from "./database";

const apiDir = resolve(__dirname, "../..");

/** Runs the same command the api image will run: `tsx prisma/seed.ts`. */
function runSeedProcess(extraEnv: Record<string, string>) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.SEED_USER1_PASSWORD;
  delete env.SEED_USER2_PASSWORD;
  return spawnSync("pnpm", ["exec", "tsx", "prisma/seed.ts"], {
    cwd: apiDir,
    encoding: "utf8",
    env: {
      ...env,
      DATABASE_URL: process.env.TEST_DATABASE_URL as string,
      ...extraEnv,
    },
  });
}

describe("seed entry point", () => {
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  const count = async () =>
    Number(
      (
        await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM app_user`
      )[0].n,
    );
  const countObjectives = async () =>
    Number(
      (
        await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM objective`
      )[0].n,
    );

  const countDiary = async () =>
    (
      await prisma.$queryRaw<{ tasks: number; entries: number }[]>`
        SELECT (SELECT count(*) FROM task)::int AS tasks,
               (SELECT count(*) FROM entry)::int AS entries`
    )[0];

  beforeEach(() => resetDatabase());
  afterAll(() => prisma.$disconnect());

  it("fails naming both variables and writes nothing when none is set", async () => {
    const run = runSeedProcess({});

    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("SEED_USER1_PASSWORD");
    expect(run.stderr).toContain("SEED_USER2_PASSWORD");
    expect(await count()).toBe(0);
    expect(await countObjectives()).toBe(0);
    expect(await countDiary()).toEqual({ tasks: 0, entries: 0 });
  });

  it("fails and writes nothing, not even demo, when one variable is missing", async () => {
    const run = runSeedProcess({ SEED_USER1_PASSWORD: "x" });

    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("SEED_USER2_PASSWORD");
    expect(await count()).toBe(0);
    expect(await countObjectives()).toBe(0);
  });

  it("fails when a variable is defined but empty", async () => {
    const run = runSeedProcess({
      SEED_USER1_PASSWORD: "",
      SEED_USER2_PASSWORD: "x",
    });

    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("SEED_USER1_PASSWORD");
    expect(await countObjectives()).toBe(0);
  });

  it("seeds both users and prints neither passwords nor hashes", async () => {
    const first = randomBytes(18).toString("base64url");
    const second = randomBytes(18).toString("base64url");

    const run = runSeedProcess({
      SEED_USER1_PASSWORD: first,
      SEED_USER2_PASSWORD: second,
    });

    expect(run.status).toBe(0);
    expect(await count()).toBe(2);
    const output = `${run.stdout}${run.stderr}`;
    expect(output).toContain("demo");
    expect(output).not.toContain(first);
    expect(output).not.toContain(second);
    expect(output).not.toContain("$argon2");
  });

  it("is idempotent when run twice as a process", async () => {
    const env = {
      SEED_USER1_PASSWORD: randomBytes(18).toString("base64url"),
      SEED_USER2_PASSWORD: randomBytes(18).toString("base64url"),
    };

    const first = runSeedProcess(env);
    const second = runSeedProcess(env);

    expect(first.status).toBe(0);
    expect(second.status).toBe(0);
    expect(second.stdout).toContain("demo unchanged");
    expect(await count()).toBe(2);
    expect(await countObjectives()).toBe(3);
    expect(await countDiary()).toEqual({ tasks: 6, entries: 5 });

    const written = await prisma.$queryRaw<{ text: string }[]>`
      SELECT title AS text FROM task
      UNION ALL SELECT note FROM entry_item WHERE note <> ''`;
    const output = [first, second]
      .map((run) => `${run.stdout}${run.stderr}`)
      .join("");
    for (const { text } of written) expect(output).not.toContain(text);
  });
});
