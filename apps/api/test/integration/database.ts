import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

export const TEST_DB_PREFIX = "diario_test_";

/** Reads DATABASE_URL from the environment or, failing that, the root `.env`. */
export function requireDatabaseUrl(
  env: NodeJS.ProcessEnv = process.env,
  envFile = resolve(__dirname, "../../../../.env"),
): string {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (existsSync(envFile)) {
    const line = readFileSync(envFile, "utf8")
      .split("\n")
      .find((l) => l.startsWith("DATABASE_URL="));
    const value = line?.slice("DATABASE_URL=".length).trim();
    if (value) return value;
  }
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env, fill it in and start postgres (see CLAUDE.md).",
  );
}

export function withDatabaseName(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

export function databaseNameOf(url: string): string {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

export function assertTestDatabase(url: string): void {
  const name = databaseNameOf(url);
  if (!name.startsWith(TEST_DB_PREFIX)) {
    throw new Error(
      `Refusing to touch database "${name}": integration tests only act on databases named ${TEST_DB_PREFIX}*`,
    );
  }
}

async function withAdmin<T>(
  adminUrl: string,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Creates an empty throwaway database and returns its URL. */
export async function createTempDatabase(
  adminUrl: string = requireDatabaseUrl(),
): Promise<string> {
  const name = `${TEST_DB_PREFIX}${randomBytes(5).toString("hex")}`;
  await withAdmin(adminUrl, (c) => c.query(`CREATE DATABASE "${name}"`));
  return withDatabaseName(adminUrl, name);
}

export async function dropTempDatabase(
  url: string,
  adminUrl: string = requireDatabaseUrl(),
): Promise<void> {
  assertTestDatabase(url);
  const name = databaseNameOf(url);
  await withAdmin(adminUrl, (c) =>
    c.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`),
  );
}

/** Applies the versioned migrations with `prisma migrate deploy`. */
export function migrateDeploy(url: string): void {
  assertTestDatabase(url);
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    cwd: resolve(__dirname, "../.."),
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
}

/** Empties every table of `public` except Prisma's own bookkeeping. */
export async function resetDatabase(
  url: string = process.env.TEST_DATABASE_URL ?? "",
): Promise<void> {
  if (!url)
    throw new Error("TEST_DATABASE_URL is not set (globalSetup did not run).");
  assertTestDatabase(url);
  await withAdmin(url, async (c) => {
    const { rows } = await c.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables
       WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
    );
    if (rows.length === 0) return;
    const list = rows.map((r) => `"${r.tablename}"`).join(", ");
    await c.query(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
  });
}
