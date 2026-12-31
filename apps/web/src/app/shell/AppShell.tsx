import { useEffect, useRef } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router";
import { ToastHost } from "../../shared/feedback";
import { messages } from "../messages";
import { HOME_PATH, tabs } from "./tabs";

export interface AppShellProps {
  onLogout(): void;
  loggingOut?: boolean;
  logoutFailed?: boolean;
  /**
   * Moves the focus to the content, for a session that starts with a login
   * or with a retry of the session check.
   */
  focusContent?: boolean;
}

/** Frame of the application with a session: header, tabs and their content. */
export function AppShell({
  onLogout,
  loggingOut = false,
  logoutFailed = false,
  focusContent = false,
}: AppShellProps) {
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (focusContent) mainRef.current?.focus();
  }, [focusContent]);

  return (
    <>
      <header>
        <h1>{messages.appTitle}</h1>
        {/* Links, not ARIA tabs: each tab has its own address. */}
        <nav>
          {tabs.map(({ path, label }) => (
            <NavLink key={path} to={path}>
              {label}
            </NavLink>
          ))}
        </nav>
        {/* aria-disabled instead of disabled, which would drop the focus. */}
        <button
          type="button"
          aria-disabled={loggingOut || undefined}
          onClick={onLogout}
        >
          {messages.logout}
        </button>
      </header>
      {logoutFailed && (
        <p role="alert" className="error">
          {messages.logoutFailed}
        </p>
      )}
      {/* Inside the shell: the messages end with the session. */}
      <ToastHost contentRef={mainRef}>
        <main ref={mainRef} tabIndex={-1}>
          <Routes>
            {tabs.map(({ path, Page }) => (
              <Route key={path} path={path} element={<Page />} />
            ))}
            <Route path="*" element={<Navigate to={HOME_PATH} replace />} />
          </Routes>
        </main>
      </ToastHost>
    </>
  );
}
