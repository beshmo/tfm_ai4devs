import { PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";
import { readSeedConfig, type SeedConfig } from "./seed-config";

// Standalone on purpose: the api image has no `src/`, so the seed must not
// import from it. Later stories (E4-1.1, E5-1.1) extend this same file.

/** Fixed identifiers: identical in every environment (modelo-de-datos §9). */
export const SEED_USERS = {
  demo: { id: "a757d64a-3e97-4f3c-96eb-6f6d19bc18e1", username: "demo" },
  demo2: { id: "1a415399-a26e-4a87-8211-8468207fa747", username: "demo2" },
} as const;

export type SeedOutcome = "created" | "updated" | "unchanged";

export interface SeedResult {
  username: string;
  outcome: SeedOutcome;
}

async function seedUser(
  prisma: PrismaClient,
  user: { id: string; username: string },
  password: string,
): Promise<SeedOutcome> {
  const existing = await prisma.appUser.findUnique({
    where: { username: user.username },
    select: { passwordHash: true },
  });
  // Argon2 salts every hash, so hashing again would change the row on each run:
  // only write when the stored hash no longer matches the password.
  if (existing && (await argon2.verify(existing.passwordHash, password))) {
    return "unchanged";
  }
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await prisma.appUser.upsert({
    where: { username: user.username },
    create: { id: user.id, username: user.username, passwordHash },
    update: { passwordHash },
  });
  return existing ? "updated" : "created";
}

/** Idempotent: running it again leaves the same rows. */
export async function runSeed(
  prisma: PrismaClient,
  config: SeedConfig,
): Promise<SeedResult[]> {
  return [
    {
      username: SEED_USERS.demo.username,
      outcome: await seedUser(prisma, SEED_USERS.demo, config.demoPassword),
    },
    {
      username: SEED_USERS.demo2.username,
      outcome: await seedUser(prisma, SEED_USERS.demo2, config.demo2Password),
    },
  ];
}

async function main(): Promise<void> {
  let config: SeedConfig;
  try {
    config = readSeedConfig(process.env);
  } catch (error) {
    console.error(`seed: ${(error as Error).message}`);
    process.exitCode = 1;
    return;
  }

  const prisma = new PrismaClient();
  try {
    for (const { username, outcome } of await runSeed(prisma, config)) {
      console.log(`seed: ${username} ${outcome}`);
    }
  } catch (error) {
    // Name the failure type only: the message could echo connection details.
    console.error(`seed: failed (${(error as Error).name})`);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main();
}
