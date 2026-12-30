import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";

export default defineConfig([
  { ignores: ["**/dist/**"] },
  {
    files: ["**/*.{js,mjs,cjs,ts,mts,cts,tsx}"],
    plugins: { js },
    extends: ["js/recommended"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["**/*.js"],
    languageOptions: { sourceType: "script", globals: globals.node },
  },
  tseslint.configs.recommended,
  {
    // Clean Architecture (ADR-0002): domain and application never depend on frameworks.
    files: ["apps/api/src/domain/**/*.ts", "apps/api/src/application/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@nestjs/*", "@prisma/client", "@prisma/client/*"],
              message:
                "domain/ and application/ must not import @nestjs/* or @prisma/client (ADR-0002).",
            },
            {
              group: ["zod", "zod/*", "@diario/shared/contracts"],
              message:
                "domain/ and application/ must not import zod or @diario/shared/contracts (ADR-0002).",
            },
          ],
        },
      ],
    },
  },
  {
    // Only interface/ knows the DTOs (docs/arquitectura.md §4).
    files: ["apps/api/src/infrastructure/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@diario/shared/contracts"],
              message:
                "infrastructure/ must not import @diario/shared/contracts (ADR-0002).",
            },
          ],
        },
      ],
    },
  },
  {
    // The shared kernel is pure TypeScript: its own files only (docs/arquitectura.md §4).
    files: ["packages/shared/src/kernel/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^[^.]|(^|/)contracts($|/)",
              message:
                "packages/shared/src/kernel must not import other packages or contracts.",
            },
          ],
        },
      ],
      // `no-restricted-imports` does not see `import()`, as a call or as a type.
      "no-restricted-syntax": [
        "error",
        ...[
          // Same rule as above; `\\u002F` is "/", which a selector cannot hold.
          "ImportExpression[source.value=/^[^.]|(^|\\u002F)contracts($|\\u002F)/]",
          "ImportExpression[source.type!='Literal']",
          "TSImportType[source.value=/^[^.]|(^|\\u002F)contracts($|\\u002F)/]",
        ].map((selector) => ({
          selector,
          message:
            "packages/shared/src/kernel must not import other packages or contracts.",
        })),
      ],
    },
  },
  {
    // React rules apply to the web app only.
    files: ["apps/web/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    // Claude Code hooks: CommonJS scripts run directly by `node`.
    files: [".claude/hooks/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
]);
