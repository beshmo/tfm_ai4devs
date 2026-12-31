import { TaskListSchema, TaskSchema } from "@diario/shared/contracts";

// The example of the `Task` schema in docs/api/openapi.yaml.
const example = {
  code: "T-004",
  title: "Incidente instancia tomcat TOMCAT-1",
  status: "COMPLETED",
  completedOn: "2026-11-19",
  isAchievement: true,
  objective: {
    id: "3f1c2a9e-5b7d-4c1e-9a2f-8d6e4b0c7a11",
    title: "Mantenimiento del servicio de portales del proyecto PROYECTO-1",
    archived: false,
  },
  skills: ["Resolución de incidencias"],
  outcome:
    "Reducción del 25% de las conexiones simultáneas en las instancias tomcat TOMCAT-1",
  evidence: "https://wiki.interna/postmortems/TOMCAT-1",
  lastActivityOn: "2026-11-19",
  entryCount: 2,
};

const bare = {
  ...example,
  status: "IN_PROGRESS",
  completedOn: null,
  isAchievement: false,
  objective: null,
  skills: [],
  outcome: null,
  evidence: null,
  lastActivityOn: null,
  entryCount: 0,
};

const accepts = (value: unknown) => TaskSchema.safeParse(value).success;

describe("TaskSchema", () => {
  it("accepts the example of the contract", () => {
    expect(TaskSchema.safeParse(example).data).toStrictEqual(example);
  });

  it("accepts null in every nullable field", () => {
    expect(TaskSchema.safeParse(bare).data).toStrictEqual(bare);
  });

  it.each(Object.keys(example))("rejects a task without %s", (field) => {
    const task: Record<string, unknown> = { ...example };
    delete task[field];

    expect(accepts(task)).toBe(false);
  });

  it.each(["id", "title", "archived"])(
    "rejects an objective without %s",
    (field) => {
      const objective: Record<string, unknown> = { ...example.objective };
      delete objective[field];

      expect(accepts({ ...example, objective })).toBe(false);
    },
  );

  it.each(["id", "userId", "number"])("rejects the property %s", (property) => {
    expect(accepts({ ...example, [property]: "x" })).toBe(false);
  });

  it("rejects an extra property in the objective", () => {
    const objective = { ...example.objective, userId: "x" };

    expect(accepts({ ...example, objective })).toBe(false);
  });

  it("rejects an unknown status", () => {
    expect(accepts({ ...example, status: "CANCELLED" })).toBe(false);
  });

  it.each(["T-001", "T-999", "T-1042"])("accepts the code %s", (code) => {
    expect(accepts({ ...example, code })).toBe(true);
  });

  it.each(["T-3", "T-000", "T-0003", "t-003"])(
    "rejects the code %s",
    (code) => {
      expect(accepts({ ...example, code })).toBe(false);
    },
  );

  it.each(["completedOn", "lastActivityOn"])(
    "rejects in %s a date that does not exist or has a time",
    (field) => {
      for (const value of [
        "2026-02-29",
        "2026-13-01",
        "2026-11-19T00:00:00.000Z",
        "",
      ]) {
        expect(accepts({ ...example, [field]: value })).toBe(false);
      }
    },
  );

  it.each([-1, 1.5])("rejects the entry count %s", (entryCount) => {
    expect(accepts({ ...example, entryCount })).toBe(false);
  });
});

describe("TaskListSchema", () => {
  it.each([[[]], [[example, bare]]])("accepts the items %j", (items) => {
    expect(TaskListSchema.safeParse({ items }).success).toBe(true);
  });

  it.each([
    ["without items", {}],
    ["with an invalid item", { items: [{ ...example, code: "T-3" }] }],
    ["with an item with an extra property", { items: [{ ...bare, x: 0 }] }],
    ["with an extra property", { items: [], total: 0 }],
  ])("rejects a list %s", (_case, value) => {
    expect(TaskListSchema.safeParse(value).success).toBe(false);
  });
});
