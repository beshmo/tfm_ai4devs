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
  return lintFile(path.join(srcDir, layer, "example.ts"), code);
}

function lintFile(filePath: string, code: string): LintMessage[] {
  const run = spawnSync(
    eslintBin,
    ["--stdin", "--stdin-filename", filePath, "--format", "json"],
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

  const zodImport = 'import { z } from "zod";\nexport const x = z;\n';
  const contractsImport =
    'import { UserSchema } from "@diario/shared/contracts";\nexport const x = UserSchema;\n';

  it.each([
    ["domain", zodImport],
    ["domain", contractsImport],
    ["application", zodImport],
    ["application", contractsImport],
    ["infrastructure", contractsImport],
  ])("rejects contract imports in %s: %s", (layer, code) => {
    const errors = lint(layer, code);

    expect(errors.map((e) => e.ruleId)).toContain("no-restricted-imports");
  });

  it.each([
    ["infrastructure", zodImport],
    ["interface", zodImport],
    ["interface", contractsImport],
  ])("allows contract imports in %s: %s", (layer, code) => {
    expect(lint(layer, code)).toEqual([]);
  });

  const kernelImport =
    'import { CalendarDate } from "@diario/shared/kernel";\nexport const x = CalendarDate;\n';

  it.each(["domain", "application", "infrastructure", "interface"])(
    "allows kernel imports in %s",
    (layer) => {
      expect(lint(layer, kernelImport)).toEqual([]);
    },
  );
});

describe("shared kernel stays pure", () => {
  const kernelFile = path.join(
    repoRoot,
    "packages/shared/src/kernel/example.ts",
  );
  const importing = (source: string) =>
    `import { a } from "${source}";\nexport const x = a;\n`;

  it.each([
    "zod",
    "react",
    "node:path",
    "@diario/shared/contracts",
    "../contracts",
    "../contracts/auth",
  ])("rejects an import of %s", (source) => {
    const errors = lintFile(kernelFile, importing(source));

    expect(errors.map((e) => e.ruleId)).toContain("no-restricted-imports");
  });

  const dynamic = (source: string) =>
    `export const x = () => import("${source}");\n`;
  const asType = (source: string) => `export type X = import("${source}").A;\n`;

  it.each([
    ["dynamic", dynamic("zod")],
    ["dynamic", dynamic("../contracts")],
    ["dynamic", "export const x = (name: string) => import(name);\n"],
    ["type", asType("zod")],
    ["type", asType("@diario/shared/contracts")],
    ["type", asType("../contracts/auth")],
  ])("rejects a %s import: %s", (_kind, code) => {
    const errors = lintFile(kernelFile, code);

    expect(errors.map((e) => e.ruleId)).toContain("no-restricted-syntax");
  });

  it.each([dynamic("./calendar-date"), asType("./calendar-date")])(
    "allows its own code imported as %s",
    (code) => {
      expect(lintFile(kernelFile, code)).toEqual([]);
    },
  );

  it("allows a relative import of its own code", () => {
    expect(lintFile(kernelFile, importing("./calendar-date"))).toEqual([]);
  });
});
