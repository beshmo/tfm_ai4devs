import { randomBytes } from "node:crypto";
import { readSeedConfig, type SeedConfig } from "../../../prisma/seed-config";

const randomPassword = () => randomBytes(18).toString("base64url");

/**
 * Passwords for `demo` and `demo2` in the throwaway integration database.
 * With both `SEED_USER1_PASSWORD` and `SEED_USER2_PASSWORD` set they are used (so
 * the configured credentials are exercised); with neither, fresh random ones are
 * generated per call; with only one, `readSeedConfig` fails naming the missing
 * variable. No password is ever a literal or logged.
 */
export function seedPasswordsFrom(env: NodeJS.ProcessEnv): SeedConfig {
  const anyConfigured = Boolean(
    env.SEED_USER1_PASSWORD || env.SEED_USER2_PASSWORD,
  );
  if (anyConfigured) return readSeedConfig(env);
  return {
    demoPassword: randomPassword(),
    demo2Password: randomPassword(),
  };
}
