import { LoginRequestSchema, UserSchema } from "@diario/shared/contracts";

describe("@diario/shared/contracts", () => {
  it("validates a login request from web", () => {
    const valid = { username: "demo", password: "a-password" };

    expect(LoginRequestSchema.safeParse(valid).success).toBe(true);
    expect(LoginRequestSchema.safeParse({ username: "demo" }).success).toBe(
      false,
    );
  });

  it("validates a user from web", () => {
    expect(UserSchema.safeParse({ username: "demo" }).success).toBe(true);
    expect(UserSchema.safeParse({ username: "" }).success).toBe(false);
  });
});
