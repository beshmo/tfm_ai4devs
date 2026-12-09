import { readSessionConfig } from "../src/interface/session/session-config";

const SECRET = "s".repeat(32);

describe("readSessionConfig", () => {
  it.each([
    ["missing", {}],
    ["empty", { SESSION_SECRET: "" }],
    ["31 characters long", { SESSION_SECRET: "x".repeat(31) }],
  ])(
    "rejects a SESSION_SECRET that is %s, naming it without its value",
    (_, env) => {
      let message = "";
      try {
        readSessionConfig(env);
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toContain("SESSION_SECRET");
      if ("SESSION_SECRET" in env && env.SESSION_SECRET) {
        expect(message).not.toContain(env.SESSION_SECRET);
      }
    },
  );

  it.each([32, 64])("accepts a SESSION_SECRET of %i characters", (length) => {
    const secret = "k".repeat(length);

    expect(readSessionConfig({ SESSION_SECRET: secret }).secret).toBe(secret);
  });

  it.each([
    ["absent", undefined],
    ["empty", ""],
    ["true", "true"],
  ])("makes the cookie Secure when SESSION_COOKIE_SECURE is %s", (_, value) => {
    const env = { SESSION_SECRET: SECRET, SESSION_COOKIE_SECURE: value };

    expect(readSessionConfig(env).secure).toBe(true);
  });

  it("turns Secure off only with the literal false", () => {
    const env = { SESSION_SECRET: SECRET, SESSION_COOKIE_SECURE: "false" };

    expect(readSessionConfig(env).secure).toBe(false);
  });

  it.each(["0", "FALSE", "no", "1"])(
    "rejects SESSION_COOKIE_SECURE=%s naming the variable",
    (value) => {
      const env = { SESSION_SECRET: SECRET, SESSION_COOKIE_SECURE: value };

      expect(() => readSessionConfig(env)).toThrow(/SESSION_COOKIE_SECURE/);
    },
  );
});
