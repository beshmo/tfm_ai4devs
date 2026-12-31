import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { ApiError, fetchCurrentUser, logout } from "../../api";
import { LoadError, LoadingState } from "../../shared/states";
import { useApiClient } from "../api-context";
import { messages } from "../messages";
import { initialSessionState, sessionReducer } from "./session-state";

export interface AuthGateProps {
  renderLogin(props: {
    sessionExpired: boolean;
    onLoggedIn(): void;
  }): ReactNode;
  renderApp(props: {
    /** The content takes the focus: the session starts with a login or a retry. */
    focusContent: boolean;
    loggingOut: boolean;
    logoutFailed: boolean;
    onLogout(): void;
  }): ReactNode;
}

function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

/** Owns the session state and decides which screen is shown. */
export function AuthGate({ renderLogin, renderApp }: AuthGateProps) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const [state, dispatch] = useReducer(sessionReducer, initialSessionState);
  const [attempt, setAttempt] = useState(0);
  // The same node while checking and on error: it keeps the focus of "Reintentar".
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    // Subscribed before asking for the user, so that no loss goes unnoticed.
    const unsubscribe = apiClient.onSessionLost(() =>
      dispatch({ type: "session-lost" }),
    );
    const controller = new AbortController();
    const { signal } = controller;

    // An aborted request also rejects with `NetworkError`: its result is ignored.
    fetchCurrentUser(apiClient, { signal }).then(
      () => {
        if (!signal.aborted) dispatch({ type: "session-found" });
      },
      (error: unknown) => {
        if (signal.aborted) return;
        dispatch({
          type: isUnauthenticated(error) ? "no-session" : "check-failed",
        });
      },
    );

    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [apiClient, attempt]);

  async function handleLogout() {
    // React renders between two clicks, so the state is up to date on the second.
    if (state.status === "authenticated" && state.loggingOut) return;
    dispatch({ type: "logout-started" });
    const controller = new AbortController();
    // A logout belongs to its session: once that is lost, a late answer must not
    // touch the next one.
    const unsubscribe = apiClient.onSessionLost(() => controller.abort());
    try {
      await logout(apiClient, { signal: controller.signal });
      queryClient.clear();
      dispatch({ type: "logged-out" });
    } catch {
      // Aborted means that the session is already lost, as when the logout itself
      // gets a 401. Otherwise the cookie may be alive: not shown as logged out.
      if (!controller.signal.aborted) dispatch({ type: "logout-failed" });
    } finally {
      unsubscribe();
    }
  }

  switch (state.status) {
    case "checking":
    case "unavailable":
      return (
        <main ref={mainRef} tabIndex={-1}>
          {state.status === "checking" ? (
            <LoadingState />
          ) : (
            <LoadError
              message={messages.unavailable}
              focusFallbackRef={mainRef}
              onRetry={() => {
                dispatch({ type: "retry" });
                setAttempt((previous) => previous + 1);
              }}
            />
          )}
        </main>
      );
    case "anonymous":
      return renderLogin({
        sessionExpired: state.sessionExpired,
        onLoggedIn: () => dispatch({ type: "logged-in" }),
      });
    case "authenticated":
      return renderApp({
        focusContent: state.fromLogin || attempt > 0,
        loggingOut: state.loggingOut,
        logoutFailed: state.logoutFailed,
        onLogout: () => void handleLogout(),
      });
  }
}
