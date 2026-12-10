import { seedPasswordsFrom } from "./seed-passwords";

// Values below are throwaway markers for the assertions, not real credentials.
describe("seedPasswordsFrom", () => {
  it("returns the configured passwords when both variables are defined", () => {
    const env = {
      SEED_USER1_PASSWORD: "marker-first",
      SEED_USER2_PASSWORD: "marker-second",
    };

    expect(seedPasswordsFrom(env)).toEqual({
      demoPassword: "marker-first",
      demo2Password: "marker-second",
    });
  });

  it("generates two different random passwords when neither is defined", () => {
    const first = seedPasswordsFrom({});
    const second = seedPasswordsFrom({});

    const all = [
      first.demoPassword,
      first.demo2Password,
      second.demoPassword,
      second.demo2Password,
    ];
    expect(new Set(all).size).toBe(4);
    for (const password of all)
      expect(password.length).toBeGreaterThanOrEqual(16);
  });

  it("fails naming the missing variable when only one is defined, without echoing the other", () => {
    const only1 = { SEED_USER1_PASSWORD: "marker-one" };
    const only2 = { SEED_USER2_PASSWORD: "marker-two" };

    expect(() => seedPasswordsFrom(only1)).toThrow(/SEED_USER2_PASSWORD/);
    expect(() => seedPasswordsFrom(only1)).not.toThrow(/marker-one/);
    expect(() => seedPasswordsFrom(only2)).toThrow(/SEED_USER1_PASSWORD/);
    expect(() => seedPasswordsFrom(only2)).not.toThrow(/marker-two/);
  });
});
