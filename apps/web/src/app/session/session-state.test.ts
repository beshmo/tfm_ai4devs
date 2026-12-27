import {
  initialSessionState,
  sessionReducer,
  type SessionAction,
  type SessionState,
} from "./session-state";

function after(...types: SessionAction["type"][]): SessionState {
  return types.reduce<SessionState>(
    (state, type) => sessionReducer(state, { type }),
    initialSessionState,
  );
}

describe("session state", () => {
  it("starts checking the session", () => {
    expect(initialSessionState).toEqual({ status: "checking" });
  });

  it("goes to the authenticated state when the check finds a session", () => {
    expect(after("session-found")).toEqual({
      status: "authenticated",
      fromLogin: false,
      loggingOut: false,
      logoutFailed: false,
    });
  });

  it("goes to anonymous without a notice on a 401 at startup", () => {
    // The client reports the lost session before the request rejects.
    expect(after("session-lost", "no-session")).toEqual({
      status: "anonymous",
      sessionExpired: false,
    });
  });

  it("is unavailable after any other failure of the check", () => {
    expect(after("check-failed")).toEqual({ status: "unavailable" });
  });

  it("checks again on retry", () => {
    expect(after("check-failed", "retry")).toEqual({ status: "checking" });
  });

  it("remembers that the session came from a login", () => {
    expect(after("no-session", "logged-in")).toMatchObject({
      status: "authenticated",
      fromLogin: true,
    });
  });

  it("warns about the expiry when the session is lost while authenticated", () => {
    expect(after("session-found", "session-lost")).toEqual({
      status: "anonymous",
      sessionExpired: true,
    });
  });

  it("does not warn when the session is lost during a logout", () => {
    expect(after("session-found", "logout-started", "session-lost")).toEqual({
      status: "anonymous",
      sessionExpired: false,
    });
  });

  it("keeps the same state when the loss is reported again", () => {
    const state = after("session-found", "session-lost");

    expect(sessionReducer(state, { type: "session-lost" })).toBe(state);
  });

  it("goes to anonymous without a notice after a logout", () => {
    expect(after("session-found", "logout-started", "logged-out")).toEqual({
      status: "anonymous",
      sessionExpired: false,
    });
  });

  it("stays authenticated with an error when the logout fails", () => {
    expect(
      after("session-found", "logout-started", "logout-failed"),
    ).toMatchObject({
      status: "authenticated",
      loggingOut: false,
      logoutFailed: true,
    });
  });

  it("clears the logout error when the logout is retried", () => {
    expect(
      after(
        "session-found",
        "logout-started",
        "logout-failed",
        "logout-started",
      ),
    ).toMatchObject({ loggingOut: true, logoutFailed: false });
  });

  it("ignores a late logout failure once anonymous", () => {
    expect(after("session-found", "session-lost", "logout-failed")).toEqual({
      status: "anonymous",
      sessionExpired: true,
    });
  });
});
