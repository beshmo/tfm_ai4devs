import { useMutation } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { createApiClient } from "../api";
import { useToast } from "../shared/feedback";
import { saveFailedMessage } from "../shared/messages";
import { server } from "../test/server";
import { App } from "./App";
import { useApiClient } from "./api-context";
import { createQueryClient } from "./query-client";

const SAVED = "Tarea guardada.";
const SAVE = "Guardar tarea";

// Tells that a save has finished, whether or not anything can show its result.
const saveSettled = vi.hoisted(() => vi.fn());

// The tabs have no content yet: these stand for a story that fills them.
vi.mock("../features/tasks/TasksPage", () => ({
  TasksPage: function TasksProbe() {
    const apiClient = useApiClient();
    const toast = useToast();
    const save = useMutation({
      mutationFn: () =>
        apiClient.request("/tasks", { method: "POST", body: {} }),
      onSuccess: () => toast.showSuccess(SAVED),
      onError: () => toast.showError(saveFailedMessage()),
      onSettled: () => saveSettled(),
    });
    return (
      <button type="button" onClick={() => save.mutate()}>
        {SAVE}
      </button>
    );
  },
}));
vi.mock("../features/objectives/ObjectivesPage", () => ({
  ObjectivesPage: () => <p>fake objectives content</p>,
}));

const saved = () => new HttpResponse(null, { status: 204 });
const rejected = () =>
  HttpResponse.json(
    { code: "VALIDATION_ERROR", message: "Title is required" },
    { status: 400 },
  );

/** A fake API that keeps who is logged in, like the session cookie does. */
function fakeApi() {
  const api = { user: "demo" as string | null };
  server.use(
    http.get("/api/auth/me", () =>
      api.user
        ? HttpResponse.json({ username: api.user })
        : HttpResponse.json(
            { code: "UNAUTHENTICATED", message: "No session" },
            { status: 401 },
          ),
    ),
    http.post("/api/auth/login", () => {
      api.user = "demo2";
      return HttpResponse.json({ username: api.user });
    }),
    http.post("/api/auth/logout", () => {
      api.user = null;
      return saved();
    }),
  );
  return api;
}

function saveAnswers(resolver: () => Response | Promise<Response>) {
  server.use(http.post("/api/tasks", resolver));
}

/** A save that stays pending until the returned function answers it. */
function pendingSave() {
  let answer: ((response: Response) => void) | undefined;
  saveAnswers(() => new Promise<Response>((resolve) => (answer = resolve)));
  return async (response: Response) => {
    await vi.waitFor(() => expect(answer).toBeDefined());
    answer!(response);
    await vi.waitFor(() => expect(saveSettled).toHaveBeenCalled());
  };
}

function renderApp() {
  window.history.replaceState(null, "", "/tasks");
  const queryClient = createQueryClient();
  const apiClient = createApiClient({ queryClient });
  render(<App queryClient={queryClient} apiClient={apiClient} />);
  return { apiClient, user: userEvent.setup() };
}

type Rendered = ReturnType<typeof renderApp>;

const saveButton = () => screen.findByRole("button", { name: SAVE });
const openTab = (user: Rendered["user"], name: string) =>
  user.click(screen.getByRole("link", { name }));

function expectNoMessage() {
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(screen.getByRole("alert")).toBeEmptyDOMElement();
}

/** The two ways a session ends, both leaving the login screen. */
const SESSION_ENDS: [
  string,
  (app: Rendered, api: { user: string | null }) => Promise<void>,
][] = [
  [
    "a logout",
    async ({ user }) => {
      await user.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    },
  ],
  [
    "a 401",
    async ({ apiClient }, api) => {
      api.user = null;
      await act(() => apiClient.request("/auth/me").catch(() => undefined));
    },
  ],
];

async function logIn(user: Rendered["user"]) {
  await user.type(await screen.findByLabelText("Usuario"), "demo2");
  await user.type(
    screen.getByLabelText("Contraseña"),
    "invented-secret{Enter}",
  );
  await screen.findByRole("navigation");
}

describe("App feedback", () => {
  beforeEach(() => {
    saveSettled.mockClear();
  });

  it("shows the success of a save", async () => {
    fakeApi();
    saveAnswers(saved);
    const { user } = renderApp();

    await user.click(await saveButton());

    expect(await screen.findByText(SAVED)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(SAVED);
  });

  it("shows a failed save without the API message, until it succeeds", async () => {
    fakeApi();
    saveAnswers(rejected);
    const { user } = renderApp();

    await user.click(await saveButton());

    await vi.waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        /^No se pudo guardar/,
      ),
    );
    expect(screen.queryByText(/Title is required/)).not.toBeInTheDocument();

    saveAnswers(saved);
    await user.click(await saveButton());

    expect(await screen.findByText(SAVED)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("shows the message of a save that ends in another tab", async () => {
    fakeApi();
    const answer = pendingSave();
    const { user } = renderApp();
    await user.click(await saveButton());
    await openTab(user, "Objetivos");
    await screen.findByText("fake objectives content");

    await act(() => answer(saved()));

    expect(await screen.findByText(SAVED)).toBeInTheDocument();
  });

  it("keeps a visible message when the tab changes", async () => {
    fakeApi();
    saveAnswers(rejected);
    const { user } = renderApp();
    await user.click(await saveButton());
    await screen.findByText(saveFailedMessage());

    await openTab(user, "Objetivos");
    await screen.findByText("fake objectives content");

    expect(screen.getByText(saveFailedMessage())).toBeInTheDocument();
  });

  it("focuses the main content when a closed message leaves no control behind", async () => {
    fakeApi();
    saveAnswers(rejected);
    const { user } = renderApp();
    await user.click(await saveButton());
    await screen.findByText(saveFailedMessage());
    (document.activeElement as HTMLElement).blur();

    screen.getByRole("button", { name: "Cerrar" }).focus();
    await user.keyboard("{Enter}");

    expect(screen.getByRole("main")).toHaveFocus();
  });

  describe.each(SESSION_ENDS)("when the session ends by %s", (_way, end) => {
    it("drops the message on screen, also for the next session", async () => {
      const api = fakeApi();
      saveAnswers(rejected);
      const app = renderApp();
      await app.user.click(await saveButton());
      await screen.findByText(saveFailedMessage());

      await end(app, api);

      await screen.findByRole("button", { name: "Entrar" });
      expect(screen.queryByText(saveFailedMessage())).not.toBeInTheDocument();
      await logIn(app.user);
      expectNoMessage();
    });

    it.each([
      ["success", saved],
      ["failure", rejected],
    ])("shows nothing for a late %s", async (_kind, response) => {
      const api = fakeApi();
      const answer = pendingSave();
      const app = renderApp();
      await app.user.click(await saveButton());
      await end(app, api);
      await logIn(app.user);

      await act(() => answer(response()));

      expectNoMessage();
    });
  });
});
