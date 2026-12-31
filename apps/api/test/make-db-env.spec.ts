import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const repoRoot = resolve(__dirname, "../../..");
const VARIABLES = [
  "DATABASE_URL",
  "SEED_USER1_PASSWORD",
  "SEED_USER2_PASSWORD",
] as const;

// Fictional values with characters a shell or make would expand or split on.
const DOTENV = [
  "DATABASE_URL=postgresql://fake:fake@127.0.0.1:1/fake",
  `SEED_USER1_PASSWORD="pa ss $HOME $(id) #1 'q' ; &"`,
  `SEED_USER2_PASSWORD='two $$ \`id\` #2 "q"'`,
];
const EXPECTED = {
  DATABASE_URL: "postgresql://fake:fake@127.0.0.1:1/fake",
  SEED_USER1_PASSWORD: "pa ss $HOME $(id) #1 'q' ; &",
  SEED_USER2_PASSWORD: 'two $$ `id` #2 "q"',
};

// Runs the real Makefile in a scratch directory, with a stand-in for pnpm that records
// the variables it receives: the developer's `.env` and database are never used.
describe("make database targets and the root .env", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "diario-make-env-"));
    cpSync(join(repoRoot, "Makefile"), join(dir, "Makefile"));
    cpSync(join(repoRoot, "apps/api/scripts"), join(dir, "apps/api/scripts"), {
      recursive: true,
    });
    writeFileSync(
      join(dir, "fake-pnpm"),
      [
        "#!/bin/sh",
        ...VARIABLES.map(
          (name) => `printf '%s' "\${${name}-<unset>}" > ${name}.seen`,
        ),
        'exit "${FAKE_EXIT:-0}"',
      ].join("\n"),
      { mode: 0o755 },
    );
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const writeDotenv = () =>
    writeFileSync(join(dir, ".env"), `${DOTENV.join("\n")}\n`);

  function make(target: string, env: Record<string, string> = {}) {
    const result = spawnSync("make", [target, `PNPM=${dir}/fake-pnpm`], {
      cwd: dir,
      env: { PATH: process.env.PATH, ...env } as NodeJS.ProcessEnv,
      encoding: "utf8",
    });
    return { status: result.status, output: result.stdout + result.stderr };
  }

  const seen = () =>
    Object.fromEntries(
      VARIABLES.map((name) => [
        name,
        readFileSync(join(dir, `${name}.seen`), "utf8"),
      ]),
    );

  describe.each(["db-migrate", "db-migrate-dev", "db-seed"])("%s", (target) => {
    it("passes the .env values to the command, verbatim", () => {
      writeDotenv();

      expect(make(target).status).toBe(0);
      expect(seen()).toEqual(EXPECTED);
    });

    it("lets a variable already in the environment win over .env", () => {
      writeDotenv();

      make(target, {
        DATABASE_URL: "from-environment",
        SEED_USER2_PASSWORD: "",
      });

      expect(seen()).toEqual({
        ...EXPECTED,
        DATABASE_URL: "from-environment",
        SEED_USER2_PASSWORD: "",
      });
    });

    it("runs silently about it when there is no .env", () => {
      const { status, output } = make(target, { DATABASE_URL: "only-env" });

      expect(status).toBe(0);
      expect(output).not.toContain(".env not found");
      expect(seen()).toEqual({
        DATABASE_URL: "only-env",
        SEED_USER1_PASSWORD: "<unset>",
        SEED_USER2_PASSWORD: "<unset>",
      });
    });

    it("keeps the exit code of the command and prints no value", () => {
      writeDotenv();

      const { status, output } = make(target, { FAKE_EXIT: "7" });

      expect(status).not.toBe(0);
      expect(output).toMatch(/Error 7\b/);
      for (const value of Object.values(EXPECTED)) {
        expect(output).not.toContain(value);
      }
    });
  });
});
