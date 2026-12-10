import { UnauthenticatedError } from "../../application/auth/errors";
import { currentUserIdFactory } from "./current-user-id.decorator";

function contextFor(request: object) {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as never;
}

describe("currentUserIdFactory", () => {
  it("returns the user id of the session", () => {
    const req = { session: { userId: "id-demo" } };
    expect(currentUserIdFactory(undefined, contextFor(req))).toBe("id-demo");
  });

  it.each([
    ["no session", {}],
    ["no user id", { session: {} }],
    ["an empty user id", { session: { userId: "" } }],
  ])("throws UnauthenticatedError with %s", (_, req) => {
    expect(() => currentUserIdFactory(undefined, contextFor(req))).toThrow(
      UnauthenticatedError,
    );
  });

  it("ignores identities sent in the query, the body and the headers", () => {
    const req = {
      session: { userId: "id-demo" },
      query: { userId: "id-demo2" },
      body: { userId: "id-demo2" },
      headers: { "x-user-id": "id-demo2", "x-username": "demo2" },
    };
    expect(currentUserIdFactory(undefined, contextFor(req))).toBe("id-demo");
  });

  it("does not fall back to those sources when the session has no user", () => {
    const req = {
      session: {},
      query: { userId: "id-demo2" },
      body: { userId: "id-demo2" },
      headers: { "x-user-id": "id-demo2" },
    };
    expect(() => currentUserIdFactory(undefined, contextFor(req))).toThrow(
      UnauthenticatedError,
    );
  });
});
