import { LoginRequestSchema, UserSchema } from "@diario/shared/contracts";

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

  it.each(["x\u0000", "a\u0007b", "\ud800abc", "abc\udc00", "a\u007fb"])(
    "rejects the username %j (control character or lone surrogate)",
    (username) => {
      expect(LoginRequestSchema.safeParse({ ...valid, username }).success).toBe(
        false,
      );
      expect(UserSchema.safeParse({ username }).success).toBe(false);
    },
  );

  it.each(["demo", "José", "名前", "a b", "😀"])(
    "accepts the username %j",
    (username) => {
      expect(LoginRequestSchema.safeParse({ ...valid, username }).success).toBe(
        true,
      );
      expect(UserSchema.safeParse({ username }).success).toBe(true);
    },
  );

  it("rejects a password with a NUL but accepts other characters", () => {
    expect(
      LoginRequestSchema.safeParse({ ...valid, password: "p\u0000q" }).success,
    ).toBe(false);
    expect(
      LoginRequestSchema.safeParse({ ...valid, password: "p\u0007 \u00e9😀" })
        .success,
    ).toBe(true);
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
