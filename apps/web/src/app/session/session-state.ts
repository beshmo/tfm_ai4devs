/** What the application knows about the session (design.md, decision 1). */
export type SessionState =
  | { status: "checking" }
  | { status: "unavailable" }
  | { status: "anonymous"; sessionExpired: boolean }
  | {
      status: "authenticated";
      fromLogin: boolean;
      loggingOut: boolean;
      logoutFailed: boolean;
    };

export interface SessionAction {
  type:
    | "session-found"
    | "no-session"
    | "check-failed"
    | "retry"
    | "logged-in"
    | "logout-started"
    | "logged-out"
    | "logout-failed"
    | "session-lost";
}

export const initialSessionState: SessionState = { status: "checking" };

function authenticated(fromLogin: boolean): SessionState {
  return {
    status: "authenticated",
    fromLogin,
    loggingOut: false,
    logoutFailed: false,
  };
}

export function sessionReducer(
  state: SessionState,
  action: SessionAction,
): SessionState {
  switch (action.type) {
    case "session-found":
      return authenticated(false);
    case "logged-in":
      return authenticated(true);
    case "no-session":
      return { status: "anonymous", sessionExpired: false };
    case "check-failed":
      return { status: "unavailable" };
    case "retry":
      return initialSessionState;
    default:
      // The remaining actions only mean something while authenticated, which is
      // why several 401 responses at once produce a single login screen.
      if (state.status !== "authenticated") return state;
  }

  switch (action.type) {
    case "logout-started":
      return { ...state, loggingOut: true, logoutFailed: false };
    case "logout-failed":
      return { ...state, loggingOut: false, logoutFailed: true };
    case "logged-out":
      return { status: "anonymous", sessionExpired: false };
    case "session-lost":
      return { status: "anonymous", sessionExpired: !state.loggingOut };
  }
}
