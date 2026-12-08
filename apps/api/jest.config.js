/** @type {import('jest').Config} */
const base = {
  preset: "ts-jest",
  testEnvironment: "node",
  rootDir: ".",
};

module.exports = {
  projects: [
    {
      ...base,
      displayName: "unit",
      testMatch: ["<rootDir>/src/**/*.spec.ts", "<rootDir>/test/**/*.spec.ts"],
    },
    {
      ...base,
      displayName: "contract",
      testMatch: ["<rootDir>/test/**/*.e2e-spec.ts"],
    },
    {
      ...base,
      displayName: "integration",
      testMatch: ["<rootDir>/test/**/*.int-spec.ts"],
      globalSetup: "<rootDir>/test/integration/global-setup.ts",
      globalTeardown: "<rootDir>/test/integration/global-teardown.ts",
      testTimeout: 30000,
    },
  ],
  // Integration tests share one database: run them one file at a time.
  maxWorkers: 1,
};
