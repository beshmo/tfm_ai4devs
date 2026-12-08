export interface SeedConfig {
  demoPassword: string;
  demo2Password: string;
}

const VARIABLES = {
  demoPassword: "SEED_USER1_PASSWORD",
  demo2Password: "SEED_USER2_PASSWORD",
} as const;

/**
 * Reads the seed passwords from an environment object. It fails before anything
 * is written if a variable is missing or empty, naming each one but never
 * echoing a value (OWASP A02, A05).
 */
export function readSeedConfig(env: NodeJS.ProcessEnv): SeedConfig {
  const missing = Object.values(VARIABLES).filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(
      `Missing seed password environment variable(s): ${missing.join(", ")}`,
    );
  }
  return {
    demoPassword: env[VARIABLES.demoPassword] as string,
    demo2Password: env[VARIABLES.demo2Password] as string,
  };
}
