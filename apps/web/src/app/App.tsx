import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { BrowserRouter, useNavigate } from "react-router";
import type { ApiClient } from "../api";
import {
  apiClient as defaultApiClient,
  queryClient as defaultQueryClient,
} from "./api-client";
import { ApiClientContext } from "./api-context";
import { AuthGate } from "./session/AuthGate";
import { LoginPage, type LoginPageProps } from "./session/LoginPage";
import { AppShell } from "./shell/AppShell";
import { HOME_PATH } from "./shell/tabs";

/** A login always leads to the diary, whatever the address it was made from. */
function LoginScreen({ sessionExpired, onLoggedIn }: LoginPageProps) {
  const navigate = useNavigate();
  return (
    <LoginPage
      sessionExpired={sessionExpired}
      onLoggedIn={() => {
        void navigate(HOME_PATH, { replace: true });
        onLoggedIn();
      }}
    />
  );
}

export interface AppProps {
  queryClient?: QueryClient;
  /** Must be built on `queryClient`, which it empties when the session is lost. */
  apiClient?: ApiClient;
}

export function App({
  queryClient = defaultQueryClient,
  apiClient = defaultApiClient,
}: AppProps) {
  return (
    <QueryClientProvider client={queryClient}>
      <ApiClientContext value={apiClient}>
        {/* As a transition, the navigation of a login would be painted after the
            new session, mounting the tab of the old address for an instant. */}
        <BrowserRouter useTransitions={false}>
          <AuthGate
            renderLogin={(props) => <LoginScreen {...props} />}
            renderApp={({ fromLogin, ...props }) => (
              <AppShell {...props} focusContent={fromLogin} />
            )}
          />
        </BrowserRouter>
      </ApiClientContext>
    </QueryClientProvider>
  );
}
