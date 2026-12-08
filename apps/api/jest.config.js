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
  ],
};
