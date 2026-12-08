import { loginAttemptKey } from "./login-attempt-key";

describe("loginAttemptKey", () => {
  it("treats case and surrounding spaces as the same key", () => {
    expect(loginAttemptKey(" Demo ")).toBe(loginAttemptKey("demo"));
    expect(loginAttemptKey("DEMO")).toBe(loginAttemptKey("demo"));
  });

  it("gives different users different keys", () => {
    expect(loginAttemptKey("demo")).not.toBe(loginAttemptKey("demo2"));
  });

  it("gives an unknown username its own key by the same rule", () => {
    expect(loginAttemptKey(" Nobody ")).toBe("nobody");
  });

  it("takes only the username, so the client address cannot take part", () => {
    expect(loginAttemptKey.length).toBe(1);
  });
});
