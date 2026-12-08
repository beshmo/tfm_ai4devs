import {
  assertTestDatabase,
  requireDatabaseUrl,
  resetDatabase,
  withDatabaseName,
} from "./database";

describe("integration harness guards", () => {
  it("fails with a clear message when DATABASE_URL is missing", () => {
    expect(() => requireDatabaseUrl({}, "/nonexistent/.env")).toThrow(
      /DATABASE_URL is not set/,
    );
  });

  it("uses DATABASE_URL from the environment", () => {
    expect(requireDatabaseUrl({ DATABASE_URL: "postgresql://x/y" })).toBe(
      "postgresql://x/y",
    );
  });

  it("refuses databases that are not throwaway test databases", async () => {
    const url = withDatabaseName("postgresql://u:p@127.0.0.1:5432/x", "diario");
    expect(() => assertTestDatabase(url)).toThrow(/Refusing to touch/);
    await expect(resetDatabase(url)).rejects.toThrow(/Refusing to touch/);
  });

  it("accepts throwaway test databases", () => {
    const url = withDatabaseName(
      "postgresql://u:p@127.0.0.1:5432/x",
      "diario_test_abc123",
    );
    expect(() => assertTestDatabase(url)).not.toThrow();
  });
});
