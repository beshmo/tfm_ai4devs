import {
  CreateObjectiveRequestSchema,
  ObjectiveIdParamSchema,
  ObjectiveListSchema,
  ObjectiveSchema,
  UpdateObjectiveRequestSchema,
} from "@diario/shared/contracts";

const EMOJI = "\u{1F600}";
const NUL = "a\u0000b";
const LONE_SURROGATE = "a\ud800b";
const TEXT_FIELDS = ["title", "description", "measurement"] as const;
const LIMITS = { title: 200, description: 2000, measurement: 2000 } as const;

const pathsOf = (result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[] }[] };
}) => result.error?.issues.map((issue) => issue.path.join(".")) ?? [];

describe.each([
  ["CreateObjectiveRequestSchema", CreateObjectiveRequestSchema],
  ["UpdateObjectiveRequestSchema", UpdateObjectiveRequestSchema],
])("%s: texts", (_name, schema) => {
  const parse = (field: string, value: unknown) =>
    schema.safeParse({ title: "Title", [field]: value });

  it.each([null, "", "   ", " \t\n "])("rejects the title %j", (title) => {
    const result = parse("title", title);

    expect(result.success).toBe(false);
    expect(pathsOf(result)).toContain("title");
  });

  it.each(TEXT_FIELDS)("trims %s", (field) => {
    expect(parse(field, "  a  b \n").data).toMatchObject({ [field]: "a  b" });
  });

  it.each(["description", "measurement"])(
    "accepts null, empty and blank in %s",
    (field) => {
      expect(parse(field, null).data).toMatchObject({ [field]: null });
      expect(parse(field, "").data).toMatchObject({ [field]: "" });
      expect(parse(field, " \n ").data).toMatchObject({ [field]: "" });
    },
  );

  it.each(TEXT_FIELDS)(
    "accepts %s at its limit, counted in code points after trimming",
    (field) => {
      const limit = LIMITS[field];
      for (const value of [
        "a".repeat(limit),
        EMOJI.repeat(limit),
        `  ${"a".repeat(limit)}\n`,
      ]) {
        expect(parse(field, value).success).toBe(true);
      }
    },
  );

  it.each(TEXT_FIELDS)("rejects %s over its limit", (field) => {
    const limit = LIMITS[field];
    for (const value of ["a".repeat(limit + 1), EMOJI.repeat(limit + 1)]) {
      const result = parse(field, value);

      expect(result.success).toBe(false);
      expect(pathsOf(result)).toContain(field);
    }
  });

  it.each(TEXT_FIELDS)("rejects NUL and a lone surrogate in %s", (field) => {
    for (const value of [NUL, LONE_SURROGATE, "\udc00"]) {
      const result = parse(field, value);

      expect(result.success).toBe(false);
      expect(pathsOf(result)).toContain(field);
    }
  });

  it.each(TEXT_FIELDS)("accepts inner line breaks and tabs in %s", (field) => {
    expect(parse(field, "one\n\ttwo").data).toMatchObject({
      [field]: "one\n\ttwo",
    });
  });

  it.each(["userId", "id", "archived", "counts"])(
    "rejects the unknown property %s",
    (property) => {
      expect(parse(property, "x").success).toBe(false);
    },
  );

  it.each([undefined, null, [], "Title", 1])("rejects the body %j", (body) => {
    expect(schema.safeParse(body).success).toBe(false);
  });
});

describe("CreateObjectiveRequestSchema", () => {
  it("requires a title", () => {
    const result = CreateObjectiveRequestSchema.safeParse({
      description: "x",
    });

    expect(pathsOf(result)).toContain("title");
  });
});

describe("UpdateObjectiveRequestSchema", () => {
  it.each([{ title: "Title" }, { description: null }, { measurement: "" }])(
    "accepts a single field: %j",
    (body) => {
      expect(UpdateObjectiveRequestSchema.safeParse(body).data).toStrictEqual(
        body,
      );
    },
  );

  it("rejects an empty edition", () => {
    expect(UpdateObjectiveRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe("ObjectiveIdParamSchema", () => {
  it.each([
    "3f2b1c9a-5d4e-4f6a-8b7c-1a2b3c4d5e6f",
    "3F2B1C9A-5D4E-4F6A-8B7C-1A2B3C4D5E6F",
    "00000000-0000-0000-0000-000000000001",
  ])("accepts %s", (id) => {
    expect(ObjectiveIdParamSchema.safeParse({ id }).success).toBe(true);
  });

  it.each(["not-a-uuid", "", "3f2b1c9a-5d4e-4f6a-8b7c-1a2b3c4d5e6"])(
    "rejects %j with the path id",
    (id) => {
      expect(pathsOf(ObjectiveIdParamSchema.safeParse({ id }))).toEqual(["id"]);
    },
  );
});

describe("ObjectiveSchema", () => {
  const objective = {
    id: "3f2b1c9a-5d4e-4f6a-8b7c-1a2b3c4d5e6f",
    title: "Title",
    description: null,
    measurement: "Measured",
    archived: false,
    counts: { tasks: 0, completed: 0, achievements: 0 },
  };

  it("accepts an objective of the contract", () => {
    expect(ObjectiveSchema.safeParse(objective).success).toBe(true);
  });

  it.each([
    ["a missing property", { ...objective, counts: undefined }],
    ["an extra property", { ...objective, userId: "x" }],
    [
      "an extra counter",
      { ...objective, counts: { ...objective.counts, x: 0 } },
    ],
    [
      "a negative counter",
      { ...objective, counts: { ...objective.counts, tasks: -1 } },
    ],
  ])("rejects %s", (_case, value) => {
    expect(ObjectiveSchema.safeParse(value).success).toBe(false);
  });
});

describe("ObjectiveListSchema", () => {
  const objective = {
    id: "3f2b1c9a-5d4e-4f6a-8b7c-1a2b3c4d5e6f",
    title: "Title",
    description: null,
    measurement: null,
    archived: true,
    counts: { tasks: 3, completed: 1, achievements: 2 },
  };

  it.each([[[]], [[objective, objective]]])("accepts the items %j", (items) => {
    expect(ObjectiveListSchema.safeParse({ items }).success).toBe(true);
  });

  it.each([
    ["without items", {}],
    ["with an invalid item", { items: [{ ...objective, counts: undefined }] }],
    [
      "with an item with an extra property",
      { items: [{ ...objective, x: 0 }] },
    ],
    ["with an extra property", { items: [], total: 0 }],
  ])("rejects a list %s", (_case, value) => {
    expect(ObjectiveListSchema.safeParse(value).success).toBe(false);
  });
});
