import { ResourceNotFoundError } from "../../application/shared/errors";
import { InvalidObjectiveError } from "../../domain/objective/objective";
import { mapApplicationError } from "./application-error-http";

describe("mapApplicationError", () => {
  it("maps ResourceNotFoundError to 404 NOT_FOUND", () => {
    expect(mapApplicationError(new ResourceNotFoundError())).toEqual({
      status: 404,
      body: { code: "NOT_FOUND", message: "Resource not found" },
    });
  });

  it.each([
    ["title", [{ path: "title", message: "Title must not be blank" }]],
    ["", [{ path: "", message: "Title must not be blank" }]],
  ] as const)(
    "maps InvalidObjectiveError on %j to 400 VALIDATION_FAILED with detail",
    (field, details) => {
      const error = new InvalidObjectiveError(field, "Title must not be blank");

      expect(mapApplicationError(error)).toEqual({
        status: 400,
        body: {
          code: "VALIDATION_FAILED",
          message: "Request validation failed",
          details,
        },
      });
    },
  );

  it("leaves other errors unmapped", () => {
    expect(mapApplicationError(new Error("boom"))).toBeUndefined();
  });
});
