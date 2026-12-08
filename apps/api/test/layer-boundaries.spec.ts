import path from "node:path";
import { spawnSync } from "node:child_process";

const repoRoot = path.resolve(__dirname, "../../..");
const srcDir = path.join(repoRoot, "apps/api/src");
const eslintBin = path.join(repoRoot, "node_modules/.bin/eslint");

interface LintMessage {
  ruleId: string | null;
  severity: number;
}

/** Runs the real ESLint CLI so the repository's own config is what gets tested. */
function lint(layer: string, code: string): LintMessage[] {
  const run = spawnSync(
    eslintBin,
    [
      "--stdin",
      "--stdin-filename",
      path.join(srcDir, layer, "example.ts"),
      "--format",
      "json",
    ],
    { cwd: repoRoot, input: code, encoding: "utf8" },
  );
  const [result] = JSON.parse(run.stdout) as { messages: LintMessage[] }[];
  return result.messages.filter((m) => m.severity === 2);
}

describe("layer boundaries", () => {
  it.each([
    [
      "domain",
      'import { Injectable } from "@nestjs/common";\nexport const x = Injectable;\n',
    ],
    [
      "domain",
      'import { PrismaClient } from "@prisma/client";\nexport const x = PrismaClient;\n',
    ],
    [
      "application",
      'import { Injectable } from "@nestjs/common";\nexport const x = Injectable;\n',
    ],
    [
      "application",
      'import { PrismaClient } from "@prisma/client";\nexport const x = PrismaClient;\n',
    ],
    [
      "application",
      'import { Test } from "@nestjs/testing";\nexport const x = Test;\n',
    ],
  ])("rejects framework imports in %s", (layer, code) => {
    const errors = lint(layer, code);

    expect(errors.map((e) => e.ruleId)).toContain("no-restricted-imports");
  });

  it.each(["infrastructure", "interface"])(
    "allows framework imports in %s",
    (layer) => {
      const errors = lint(
        layer,
        'import { Injectable } from "@nestjs/common";\nexport const x = Injectable;\n',
      );

      expect(errors).toEqual([]);
    },
  );
});
