import { LoginRequestSchema, UserSchema } from "./auth-contracts";

describe("LoginRequestSchema", () => {
  const valid = { username: "demo", password: "a-password" };

  it("accepts a valid username and password", () => {
    expect(LoginRequestSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects a body without password", () => {
    expect(LoginRequestSchema.safeParse({ username: "demo" }).success).toBe(
      false,
    );
  });

  it("rejects a body without username", () => {
    expect(LoginRequestSchema.safeParse({ password: "x" }).success).toBe(false);
  });

  it("rejects an additional property", () => {
    expect(LoginRequestSchema.safeParse({ ...valid, extra: 1 }).success).toBe(
      false,
    );
  });

  it.each([0, 61])("rejects a username of %i characters", (length) => {
    const body = { ...valid, username: "u".repeat(length) };
    expect(LoginRequestSchema.safeParse(body).success).toBe(false);
  });

  it.each([1, 60])("accepts a username of %i characters", (length) => {
    const body = { ...valid, username: "u".repeat(length) };
    expect(LoginRequestSchema.safeParse(body).success).toBe(true);
  });

  it.each([0, 257])("rejects a password of %i characters", (length) => {
    const body = { ...valid, password: "p".repeat(length) };
    expect(LoginRequestSchema.safeParse(body).success).toBe(false);
  });

  it.each([1, 256])("accepts a password of %i characters", (length) => {
    const body = { ...valid, password: "p".repeat(length) };
    expect(LoginRequestSchema.safeParse(body).success).toBe(true);
  });
});

describe("UserSchema", () => {
  it("accepts only a username", () => {
    expect(UserSchema.safeParse({ username: "demo" }).success).toBe(true);
    expect(UserSchema.safeParse({ username: "demo", id: "1" }).success).toBe(
      false,
    );
    expect(UserSchema.safeParse({}).success).toBe(false);
  });
});
