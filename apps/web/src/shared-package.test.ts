import { LoginRequestSchema, UserSchema } from "@diario/shared/contracts";
import { CalendarDate, TASK_STATUSES } from "@diario/shared/kernel";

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

describe("@diario/shared/kernel", () => {
  it("handles calendar dates from web", () => {
    const newYear = CalendarDate.fromIso("2027-01-01");

    expect(newYear.daysSince(CalendarDate.fromIso("2026-12-31"))).toBe(1);
  });

  it("loads the task statuses from web", () => {
    expect(TASK_STATUSES).toContain("IN_PROGRESS");
  });
});
