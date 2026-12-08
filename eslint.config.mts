import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import { defineConfig } from "eslint/config";

export default defineConfig([
  {
    files: ["**/*.{js,mjs,cjs,ts,mts,cts}"],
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
          ],
        },
      ],
    },
  },
  {
    // Claude Code hooks: CommonJS scripts run directly by `node`.
    files: [".claude/hooks/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
]);
