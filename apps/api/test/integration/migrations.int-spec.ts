import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import {
  createTempDatabase,
  dropTempDatabase,
  migrateDeploy,
} from "./database";

const apiDir = resolve(__dirname, "../..");

describe("migrations", () => {
  const url = process.env.TEST_DATABASE_URL as string;

  it("deploys on an empty database and creates the tables", async () => {
    const fresh = await createTempDatabase();
    const prisma = new PrismaClient({ datasourceUrl: fresh });
    try {
      migrateDeploy(fresh);
      const rows = await prisma.$queryRaw<{ tablename: string }[]>`
        SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
      const names = rows.map((r) => r.tablename);
      expect(names).toEqual(
        expect.arrayContaining([
          "app_user",
          "objective",
          "session",
          "task",
          "skill",
          "task_skill",
          "entry",
          "entry_item",
        ]),
      );
    } finally {
      await prisma.$disconnect();
      await dropTempDatabase(fresh);
    }
  });

  it("is repeatable: a second deploy applies nothing and succeeds", () => {
    const output = execFileSync(
      "pnpm",
      ["exec", "prisma", "migrate", "deploy"],
      {
        cwd: apiDir,
        env: { ...process.env, DATABASE_URL: url },
        encoding: "utf8",
      },
    );
    expect(output).toMatch(/No pending migrations to apply/);
  });

  it("has no drift between schema.prisma and the migrations", async () => {
    const shadow = await createTempDatabase();
    try {
      // exit code 2 (non-empty diff) makes execFileSync throw
      execFileSync(
        "pnpm",
        [
          "exec",
          "prisma",
          "migrate",
          "diff",
          "--from-migrations",
          "prisma/migrations",
          "--to-schema-datamodel",
          "prisma/schema.prisma",
          "--shadow-database-url",
          shadow,
          "--exit-code",
        ],
        {
          cwd: apiDir,
          env: { ...process.env, DATABASE_URL: url },
          stdio: "pipe",
        },
      );
    } finally {
      await dropTempDatabase(shadow);
    }
  });
});
