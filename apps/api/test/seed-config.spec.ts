import { readSeedConfig } from "../prisma/seed-config";

describe("readSeedConfig", () => {
  it("returns both passwords when the variables are set", () => {
    const config = readSeedConfig({
      SEED_USER1_PASSWORD: "first-secret",
      SEED_USER2_PASSWORD: "second-secret",
    });

    expect(config).toEqual({
      demoPassword: "first-secret",
      demo2Password: "second-secret",
    });
  });

  it("keeps the password exactly as given, without trimming", () => {
    const config = readSeedConfig({
      SEED_USER1_PASSWORD: " a b ",
      SEED_USER2_PASSWORD: "x",
    });

    expect(config.demoPassword).toBe(" a b ");
  });

  it("names the missing variable when one is absent", () => {
    expect(() => readSeedConfig({ SEED_USER1_PASSWORD: "x" })).toThrow(
      /SEED_USER2_PASSWORD/,
    );
  });

  it("treats an empty variable as missing", () => {
    expect(() =>
      readSeedConfig({ SEED_USER1_PASSWORD: "", SEED_USER2_PASSWORD: "x" }),
    ).toThrow(/SEED_USER1_PASSWORD/);
  });

  it("names both variables when both are missing", () => {
    expect(() => readSeedConfig({})).toThrow(
      /SEED_USER1_PASSWORD.*SEED_USER2_PASSWORD/,
    );
  });

  it("never echoes the values of the variables in the error", () => {
    expect.assertions(1);
    try {
      readSeedConfig({ SEED_USER1_PASSWORD: "leaky-value" });
    } catch (error) {
      expect((error as Error).message).not.toContain("leaky-value");
    }
  });
});
