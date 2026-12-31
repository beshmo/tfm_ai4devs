// Runs a command with the variables of the repository's root `.env`, if there is one,
// added to its environment. Variables that are already set win. The file is parsed by
// Node as data: no shell or `make` expansion, and no value is ever printed.
// Usage: node apps/api/scripts/with-root-env.mjs <command> [args...]
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import process from "node:process";

const envFile = new URL("../../../.env", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

const [command, ...args] = process.argv.slice(2);
const { status, signal, error } = spawnSync(command, args, {
  stdio: "inherit",
});
if (error) console.error(`with-root-env: cannot run ${command}: ${error.code}`);
if (signal) process.kill(process.pid, signal);
process.exit(status ?? 1);
