import { TaskCode } from "./task-code";

const code = (n: number) => TaskCode.fromNumber(n);

describe("TaskCode", () => {
  it.each([
    [1, "T-001"],
    [3, "T-003"],
    [42, "T-042"],
    [999, "T-999"],
    [1000, "T-1000"],
    [1042, "T-1042"],
  ])("writes the number %i as %s", (number, text) => {
    expect(code(number).toString()).toBe(text);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects the number %s",
    (number) => {
      expect(() => code(number)).toThrow(RangeError);
    },
  );

  it("compares numbers, not texts", () => {
    expect(code(999).compareTo(code(1000))).toBeLessThan(0);
    expect(code(1000).compareTo(code(999))).toBeGreaterThan(0);
  });

  it("is equal in order to a code of the same number", () => {
    expect(code(7).compareTo(code(7))).toBe(0);
  });

  it("is immutable", () => {
    expect(Object.isFrozen(code(7))).toBe(true);
  });
});
