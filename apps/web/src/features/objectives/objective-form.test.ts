import type { Objective } from "@diario/shared/contracts";
import { ApiError, NetworkError } from "../../api";
import {
  changedFields,
  describeSaveError,
  formValues,
  validateObjective,
  type FieldName,
  type FormValues,
} from "./objective-form";

const TITLE_REQUIRED = "Escribe un título.";
const TITLE_TOO_LONG = "El título no puede tener más de 200 caracteres.";
const DESCRIPTION_TOO_LONG =
  "La descripción no puede tener más de 2000 caracteres.";
const MEASUREMENT_TOO_LONG =
  "«Cómo se mide» no puede tener más de 2000 caracteres.";
const UNSUPPORTED = "Este texto contiene caracteres que no se pueden guardar.";
const REJECTED = "Este texto no es válido.";

const values = (changes: Partial<FormValues> = {}): FormValues => ({
  title: "Title",
  description: "",
  measurement: "",
  ...changes,
});

const errorsOf = (changes: Partial<FormValues>) =>
  validateObjective(values(changes)).errors;

describe("formValues", () => {
  it("starts empty and copies an objective, with empty texts for null", () => {
    expect(formValues()).toEqual({
      title: "",
      description: "",
      measurement: "",
    });
    const objective = {
      title: "Title",
      description: null,
      measurement: "Weekly",
    } as Objective;
    expect(formValues(objective)).toEqual(values({ measurement: "Weekly" }));
  });
});

describe("validateObjective", () => {
  it("returns the trimmed texts, with null for the empty ones", () => {
    expect(
      validateObjective(
        values({ title: "  Title  ", description: "   ", measurement: " m " }),
      ),
    ).toEqual({
      errors: {},
      data: { title: "Title", description: null, measurement: "m" },
    });
  });

  it.each([
    ["empty", ""],
    ["blank", "  \n "],
  ])("requires a title that is not %s", (_case, title) => {
    const result = validateObjective(values({ title }));

    expect(result.errors).toEqual({ title: TITLE_REQUIRED });
    expect(result.data).toBeUndefined();
  });

  it.each([
    ["letters", "a"],
    ["emojis", "🎯"],
  ])("limits the title to 200 code points of %s", (_case, character) => {
    expect(errorsOf({ title: character.repeat(200) })).toEqual({});
    expect(errorsOf({ title: character.repeat(201) })).toEqual({
      title: TITLE_TOO_LONG,
    });
  });

  it.each([
    ["description", DESCRIPTION_TOO_LONG],
    ["measurement", MEASUREMENT_TOO_LONG],
  ] as const)("limits the %s to 2000", (field, message) => {
    expect(errorsOf({ [field]: "a".repeat(2000) })).toEqual({});
    expect(errorsOf({ [field]: "a".repeat(2001) })).toEqual({
      [field]: message,
    });
  });

  it.each([
    ["a NUL", "a\0b"],
    ["a lone surrogate", "a\ud800b"],
  ])("rejects %s", (_case, text) => {
    expect(errorsOf({ description: text })).toEqual({
      description: UNSUPPORTED,
    });
  });

  it("gives one error per field, for every wrong field", () => {
    expect(
      errorsOf({
        title: "",
        description: `\0${"a".repeat(2001)}`,
        measurement: "a".repeat(2001),
      }),
    ).toEqual({
      title: TITLE_REQUIRED,
      description: DESCRIPTION_TOO_LONG,
      measurement: MEASUREMENT_TOO_LONG,
    });
  });
});

describe("changedFields", () => {
  const original = values({ description: "Old", measurement: "Weekly" });

  function changes(current: Partial<FormValues>, alwaysSend: FieldName[] = []) {
    const { data } = validateObjective({ ...original, ...current });
    return changedFields(original, data!, new Set(alwaysSend));
  }

  it("has only the fields that are different", () => {
    expect(changes({ title: "New" })).toEqual({ title: "New" });
    expect(changes({ description: "New", measurement: "Daily" })).toEqual({
      description: "New",
      measurement: "Daily",
    });
  });

  it("sends an emptied text as null", () => {
    expect(changes({ description: "  " })).toEqual({ description: null });
  });

  it("ignores spaces at the ends and finds nothing without changes", () => {
    expect(changes({ title: " Title ", description: "Old\n" })).toBeNull();
    expect(changes({})).toBeNull();
  });

  it("always includes the fields of a failed attempt", () => {
    expect(changes({}, ["title", "description"])).toEqual({
      title: "Title",
      description: "Old",
    });
  });

  it("does not send an untouched title with a line break", () => {
    const stored = values({ title: "First\nsecond" });
    const { data } = validateObjective({ ...stored, description: "New" });

    expect(changedFields(stored, data!, new Set())).toEqual({
      description: "New",
    });
  });
});

describe("describeSaveError", () => {
  const apiError = (status: number, code: string, details?: unknown) =>
    new ApiError(status, code, "secret API message", details);

  const describe_ = (error: unknown, editing = true) => {
    const result = describeSaveError(error, { editing });
    expect(JSON.stringify(result)).not.toContain("secret");
    return result;
  };

  it("explains a wrong device date", () => {
    expect(describe_(apiError(400, "CLIENT_DATE_INVALID"))).toEqual({
      message: "No se pudo guardar: la fecha de tu dispositivo no es correcta.",
      fields: {},
    });
  });

  it("explains that the edited objective is gone", () => {
    const error = apiError(404, "NOT_FOUND");

    expect(describe_(error).message).toBe(
      "No se pudo guardar: este objetivo ya no existe.",
    );
    expect(describe_(error, false).message).toBe("No se pudo guardar.");
  });

  it("marks the known fields that the server rejects", () => {
    const details = [
      { path: "title", message: "secret detail" },
      { path: "measurement", message: "secret detail" },
      { path: "counts", message: "secret detail" },
    ];

    expect(describe_(apiError(400, "VALIDATION_FAILED", details))).toEqual({
      message: "No se pudo guardar: revisa los campos marcados.",
      fields: { title: REJECTED, measurement: REJECTED },
    });
  });

  it.each([
    ["unknown fields", [{ path: "toString" }]],
    ["no details", undefined],
    ["details that are not a list", { path: "title" }],
    ["entries of another shape", [null, "title", { path: 1 }]],
  ])("gives no reason for a rejection with %s", (_case, details) => {
    expect(describe_(apiError(400, "VALIDATION_FAILED", details))).toEqual({
      message: "No se pudo guardar.",
      fields: {},
    });
  });

  it.each([
    ["a server error", apiError(500, "INTERNAL_ERROR")],
    ["a network failure", new NetworkError()],
  ])("gives no reason for %s", (_case, error) => {
    expect(describe_(error)).toEqual({
      message: "No se pudo guardar.",
      fields: {},
    });
  });
});
