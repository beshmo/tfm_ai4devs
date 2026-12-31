import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { StrictMode } from "react";
import { createApiClient } from "../../api";
import { server } from "../../test/server";
import { ApiClientContext } from "../api-context";
import { AuthGate } from "./AuthGate";

const LOGIN = "fake login screen";
const SHELL = "fake shell";
const EXPIRED = "fake expiry notice";

const signedIn = () => HttpResponse.json({ username: "demo" });
const unauthenticated = () =>
  HttpResponse.json(
    { code: "UNAUTHENTICATED", message: "No session" },
    { status: 401 },
  );

function meAnswers(resolver: () => Response | Promise<Response>) {
  server.use(http.get("/api/auth/me", resolver));
}

function renderGate({ strict = false } = {}) {
  const appProps = vi.fn();
  const queryClient = new QueryClient();
  const apiClient = createApiClient({ queryClient });
  const gate = (
    <QueryClientProvider client={queryClient}>
      <ApiClientContext value={apiClient}>
        <AuthGate
          renderLogin={({ sessionExpired }) => (
            <>
              <p>{LOGIN}</p>
              {sessionExpired && <p>{EXPIRED}</p>}
            </>
          )}
          renderApp={(props) => {
            appProps(props);
            return <p>{SHELL}</p>;
          }}
        />
      </ApiClientContext>
    </QueryClientProvider>
  );
  render(strict ? <StrictMode>{gate}</StrictMode> : gate);
  return { apiClient, appProps };
}

describe("AuthGate", () => {
  it("shows only the loading notice while the check is pending", async () => {
    let answer!: (response: Response) => void;
    meAnswers(() => new Promise<Response>((resolve) => (answer = resolve)));

    renderGate();

    expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
    expect(screen.queryByText(LOGIN)).not.toBeInTheDocument();
    expect(screen.queryByText(SHELL)).not.toBeInTheDocument();

    await vi.waitFor(() => expect(answer).toBeDefined());
    answer(signedIn());
    expect(await screen.findByText(SHELL)).toBeInTheDocument();
  });

  describe.each([
    ["plain rendering", false],
    ["StrictMode", true],
  ])("in %s", (_mode, strict) => {
    it("shows the application when there is a session", async () => {
      meAnswers(signedIn);

      renderGate({ strict });

      expect(await screen.findByText(SHELL)).toBeInTheDocument();
      expect(screen.queryByText(LOGIN)).not.toBeInTheDocument();
    });

    it("shows the login screen without any notice when there is none", async () => {
      meAnswers(unauthenticated);

      renderGate({ strict });

      expect(await screen.findByText(LOGIN)).toBeInTheDocument();
      expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
      expect(screen.queryByText(SHELL)).not.toBeInTheDocument();
    });

    it("returns to the login screen once when several requests receive 401", async () => {
      meAnswers(signedIn);
      server.use(
        http.get("/api/tasks", unauthenticated),
        http.get("/api/summary", unauthenticated),
      );
      const { apiClient } = renderGate({ strict });
      await screen.findByText(SHELL);

      await act(() =>
        Promise.allSettled([
          apiClient.request("/tasks"),
          apiClient.request("/summary"),
        ]),
      );

      expect(screen.getAllByText(LOGIN)).toHaveLength(1);
      expect(screen.getAllByText(EXPIRED)).toHaveLength(1);
      expect(screen.queryByText(SHELL)).not.toBeInTheDocument();
    });
  });

  it("does not ask to focus the content when the first check succeeds", async () => {
    meAnswers(signedIn);

    const { appProps } = renderGate();

    await screen.findByText(SHELL);
    expect(appProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ focusContent: false }),
    );
  });

  describe("retrying the check with the keyboard", () => {
    async function retryWithKeyboard() {
      meAnswers(() => new HttpResponse(null, { status: 500 }));
      const rendered = renderGate();
      const retry = await screen.findByRole("button", { name: "Reintentar" });
      let answer: ((response: Response) => void) | undefined;
      meAnswers(() => new Promise<Response>((resolve) => (answer = resolve)));
      retry.focus();
      await userEvent.keyboard("{Enter}");
      await vi.waitFor(() => expect(answer).toBeDefined());
      return { ...rendered, answer: answer! };
    }

    it("keeps the focus in the main content while it checks and if it fails again", async () => {
      const { answer } = await retryWithKeyboard();
      const main = screen.getByRole("main");
      expect(screen.getByRole("status")).toHaveTextContent("Cargando…");
      expect(main).toHaveFocus();

      answer(new HttpResponse(null, { status: 500 }));

      await screen.findByRole("alert");
      expect(screen.getByRole("main")).toBe(main);
      expect(main).toHaveFocus();
    });

    it("asks to focus the content of the application afterwards", async () => {
      const { answer, appProps } = await retryWithKeyboard();

      answer(signedIn());

      await screen.findByText(SHELL);
      expect(appProps).toHaveBeenLastCalledWith(
        expect.objectContaining({ focusContent: true }),
      );
    });
  });

  describe.each([
    ["a server error", () => new HttpResponse(null, { status: 500 })],
    [
      "a gateway HTML page",
      () => HttpResponse.html("<html>Bad gateway</html>", { status: 502 }),
    ],
    ["a network failure", () => HttpResponse.error()],
    ["an invalid 200", () => HttpResponse.html("<html>proxy</html>")],
  ])("when the check gets %s", (_case, failure) => {
    async function renderUnavailable() {
      meAnswers(failure);
      renderGate();
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "No se ha podido conectar con el servidor.",
      );
      return screen.getByRole("button", { name: "Reintentar" });
    }

    it("shows a connection error and neither screen", async () => {
      await renderUnavailable();

      expect(screen.queryByText(LOGIN)).not.toBeInTheDocument();
      expect(screen.queryByText(SHELL)).not.toBeInTheDocument();
    });

    it.each([
      ["the application", signedIn, SHELL],
      ["the login screen", unauthenticated, LOGIN],
    ])("retries and shows %s", async (_screen, recovered, expected) => {
      const retry = await renderUnavailable();
      meAnswers(recovered);

      await userEvent.click(retry);

      expect(await screen.findByText(expected)).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
