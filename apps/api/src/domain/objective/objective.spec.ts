import {
  InvalidObjectiveError,
  normalizeNewObjective,
  normalizeObjectiveChanges,
} from "./objective";

const BLANKS = ["", "   ", " \t\n\r "];

function fieldOfError(act: () => unknown): string {
  try {
    act();
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidObjectiveError);
    return (error as InvalidObjectiveError).field;
  }
  throw new Error("expected InvalidObjectiveError");
}

describe("normalizeNewObjective", () => {
  it("trims the three texts without altering their inner characters", () => {
    expect(
      normalizeNewObjective({
        title: "  Improve  the API \n",
        description: "\tline one\n\nline  two ",
        measurement: " 99.9% ",
      }),
    ).toEqual({
      title: "Improve  the API",
      description: "line one\n\nline  two",
      measurement: "99.9%",
    });
  });

  it("turns absent optional texts into null", () => {
    expect(normalizeNewObjective({ title: "Title" })).toEqual({
      title: "Title",
      description: null,
      measurement: null,
    });
  });

  it.each([null, ...BLANKS])(
    "turns the optional text %j into null",
    (value) => {
      expect(
        normalizeNewObjective({
          title: "Title",
          description: value,
          measurement: value,
        }),
      ).toEqual({ title: "Title", description: null, measurement: null });
    },
  );

  it.each(BLANKS)("rejects the blank title %j", (title) => {
    expect(fieldOfError(() => normalizeNewObjective({ title }))).toBe("title");
  });
});

describe("normalizeObjectiveChanges", () => {
  it("keeps absent fields absent", () => {
    const changes = normalizeObjectiveChanges({ title: " New title " });

    expect(changes).toStrictEqual({ title: "New title" });
  });

  it("keeps null apart from absent", () => {
    expect(normalizeObjectiveChanges({ description: null })).toStrictEqual({
      description: null,
    });
  });

  it.each(BLANKS)("turns the optional text %j into null", (value) => {
    expect(
      normalizeObjectiveChanges({ description: value, measurement: value }),
    ).toStrictEqual({ description: null, measurement: null });
  });

  it("trims the optional texts", () => {
    expect(
      normalizeObjectiveChanges({ description: " a  b ", measurement: "c\n" }),
    ).toStrictEqual({ description: "a  b", measurement: "c" });
  });

  it("rejects a blank title even with other valid changes", () => {
    expect(
      fieldOfError(() =>
        normalizeObjectiveChanges({ title: " \n", description: "valid" }),
      ),
    ).toBe("title");
  });

  it.each([{}, { title: undefined, description: undefined }])(
    "rejects a change set without changes: %j",
    (input) => {
      expect(fieldOfError(() => normalizeObjectiveChanges(input))).toBe("");
    },
  );
});
