import { ValidationFailedException } from "./validation-failed.exception";

const EMOJI = "\u{1F600}";

const detail = (path: string) => ({ path, message: `invalid ${path}` });
const entries = (count: number) =>
  Array.from({ length: count }, (_, index) => detail(`field${index}`));

/** Builds the exception from one entry and returns the path it keeps. */
const keptPath = (path: string) =>
  new ValidationFailedException([{ path, message: "Invalid" }]).details;

describe("ValidationFailedException", () => {
  it("keeps the first 20 of 21 entries in order", () => {
    const exception = new ValidationFailedException(entries(21));

    expect(exception.details).toEqual(entries(20));
    expect(exception.message).toBe("Request validation failed");
  });

  it("does not change 20 entries with paths of 100 characters", () => {
    const details = Array.from({ length: 20 }, (_, index) =>
      detail(String(index).padStart(100, "a")),
    );

    const exception = new ValidationFailedException(details);

    expect(exception.details).toEqual(details);
    expect(exception.message).toBe("Request validation failed");
  });

  it.each([
    ["101 letters to 100", "a".repeat(101), "a".repeat(100)],
    ["101 emojis to 100 whole emojis", EMOJI.repeat(101), EMOJI.repeat(100)],
    [
      "a letter and 100 emojis to the letter and 99 emojis",
      `a${EMOJI.repeat(100)}`,
      `a${EMOJI.repeat(99)}`,
    ],
  ])("cuts a path of %s", (_case, path, expected) => {
    expect(keptPath(path)).toEqual([{ path: expected, message: "Invalid" }]);
  });
});
