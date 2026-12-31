import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { createApiClient } from "../api";
import { server } from "../test/server";
import { App } from "./App";
import { createQueryClient } from "./query-client";

// Records every render of the tasks tab, even one that is replaced at once.
const tasksPageRendered = vi.hoisted(() => vi.fn());
vi.mock("../features/tasks/TasksPage", async (importOriginal) => {
  const { TasksPage } =
    await importOriginal<typeof import("../features/tasks/TasksPage")>();
  return {
    TasksPage: () => {
      tasksPageRendered();
      return <TasksPage />;
    },
  };
});

const PASSWORD = "invented-secret";
const EXPIRED = "Tu sesión ha caducado. Inicia sesión de nuevo.";
const LOGOUT_FAILED = "No se ha podido cerrar la sesión. Inténtalo de nuevo.";
const TABS = [
  ["Diario", "/diary"],
  ["Tareas", "/tasks"],
  ["Objetivos", "/objectives"],
  ["Informe", "/report"],
] as const;

const noSession = () =>
  HttpResponse.json(
    { code: "UNAUTHENTICATED", message: "No session" },
    { status: 401 },
  );

/** A fake API that keeps who is logged in, like the session cookie does. */
function fakeApi(initialUser: string | null = null) {
  const api = { user: initialUser, logoutCalls: 0 };
  server.use(
    http.get("/api/auth/me", () =>
      api.user ? HttpResponse.json({ username: api.user }) : noSession(),
    ),
    http.post("/api/auth/login", async ({ request }) => {
      const { username } = (await request.json()) as { username: string };
      api.user = username;
      return HttpResponse.json({ username });
    }),
    http.post("/api/auth/logout", () => {
      api.logoutCalls += 1;
      if (!api.user) return noSession();
      api.user = null;
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("/api/objectives", () =>
      api.user ? HttpResponse.json({ items: [] }) : noSession(),
    ),
    http.get("/api/tasks", () =>
      api.user
        ? HttpResponse.json([{ title: `Task of ${api.user}` }])
        : noSession(),
    ),
  );
  return api;
}

function renderApp(path: string) {
  window.history.replaceState(null, "", path);
  const queryClient = createQueryClient();
  const apiClient = createApiClient({ queryClient });
  render(<App queryClient={queryClient} apiClient={apiClient} />);
  const loadTasks = () =>
    queryClient.fetchQuery({
      queryKey: ["tasks"],
      queryFn: ({ signal }) => apiClient.request("/tasks", { signal }),
    });
  const cached = () =>
    queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state.data);
  // With a session, the open tab has entries of its own in the cache.
  const cachedTasks = () =>
    queryClient
      .getQueryCache()
      .findAll({ queryKey: ["tasks"] })
      .map((query) => query.state.data);
  return { apiClient, loadTasks, cached, cachedTasks, user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;

const logoutButton = () =>
  screen.getByRole("button", { name: "Cerrar sesión" });
const loginButton = () => screen.findByRole("button", { name: "Entrar" });
const shell = () => screen.findByRole("navigation");

async function logIn(user: User, username = "demo") {
  await user.type(await screen.findByLabelText("Usuario"), username);
  await user.type(screen.getByLabelText("Contraseña"), `${PASSWORD}{Enter}`);
  await shell();
}

function expectTab(name: string, path: string) {
  const links = within(screen.getByRole("navigation")).getAllByRole("link");
  expect(links.map((link) => link.textContent)).toEqual(
    TABS.map(([label]) => label),
  );
  expect(screen.getByRole("link", { current: "page" })).toHaveTextContent(name);
  expect(window.location.pathname).toBe(path);
}

function expectLoginScreen() {
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Cerrar sesión" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}

describe("App", () => {
  describe("logging in", () => {
    it.each(["/", "/tasks", "/report"])(
      "leads from %s to the diary and focuses the content",
      async (path) => {
        fakeApi();
        const { user } = renderApp(path);
        await loginButton();
        expect(window.location.pathname).toBe(path);

        await logIn(user);

        await vi.waitFor(() => expectTab("Diario", "/diary"));
        expect(screen.getByRole("main")).toHaveFocus();
      },
    );

    it("never mounts the tab of the address it was made from", async () => {
      fakeApi();
      const { user } = renderApp("/tasks");
      await loginButton();
      tasksPageRendered.mockClear();

      await logIn(user);

      await vi.waitFor(() => expectTab("Diario", "/diary"));
      expect(tasksPageRendered).not.toHaveBeenCalled();
    });

    it("keeps the address and does not move the focus with a live session", async () => {
      fakeApi("demo");
      renderApp("/tasks");

      await shell();

      expectTab("Tareas", "/tasks");
      expect(screen.getByRole("main")).not.toHaveFocus();
    });
  });

  describe("retrying the session check", () => {
    async function retry(user: string | null) {
      const api = fakeApi(user);
      server.use(
        http.get(
          "/api/auth/me",
          () => new HttpResponse(null, { status: 500 }),
          {
            once: true,
          },
        ),
      );
      const app = renderApp("/diary");
      const button = await screen.findByRole("button", { name: "Reintentar" });
      button.focus();
      await app.user.keyboard("{Enter}");
      return api;
    }

    it("focuses the content of the application with a session", async () => {
      await retry("demo");

      await shell();

      await vi.waitFor(() => expect(screen.getByRole("main")).toHaveFocus());
    });

    it("focuses the username field without a session", async () => {
      await retry(null);

      await loginButton();

      expect(screen.getByLabelText("Usuario")).toHaveFocus();
    });
  });

  describe("logging out", () => {
    it.each(TABS)(
      "returns from %s to the login screen and ends the session",
      async (_name, path) => {
        fakeApi("demo");
        const { user, apiClient } = renderApp(path);
        await shell();

        await user.click(logoutButton());

        await loginButton();
        expectLoginScreen();
        await expect(apiClient.request("/auth/me")).rejects.toMatchObject({
          status: 401,
        });
        expectLoginScreen();
      },
    );

    it("treats an already gone session as a successful logout", async () => {
      const api = fakeApi("demo");
      const { user } = renderApp("/diary");
      await shell();
      api.user = null;

      await user.click(logoutButton());

      await loginButton();
      expectLoginScreen();
    });

    it.each([
      [
        "a server error",
        () =>
          HttpResponse.json(
            { code: "INTERNAL_ERROR", message: "Unexpected error" },
            { status: 500 },
          ),
      ],
      ["a network failure", () => HttpResponse.error()],
    ])("stays in the tab after %s and can retry", async (_case, failure) => {
      fakeApi("demo");
      const { user, loadTasks, cached, cachedTasks } = renderApp("/objectives");
      await shell();
      await act(loadTasks);
      server.use(http.post("/api/auth/logout", failure, { once: true }));

      await user.click(logoutButton());

      // By text: the shell also has the (empty) alert region of the messages.
      expect(await screen.findByText(LOGOUT_FAILED)).toHaveAttribute(
        "role",
        "alert",
      );
      expect(screen.queryByText("Unexpected error")).not.toBeInTheDocument();
      expectTab("Objetivos", "/objectives");
      expect(cachedTasks()).toEqual([[{ title: "Task of demo" }]]);
      expect(logoutButton()).not.toHaveAttribute("aria-disabled");

      await user.click(logoutButton());

      await loginButton();
      expectLoginScreen();
      expect(cached()).toEqual([]);
    });

    it("sends a single request when pressed twice", async () => {
      fakeApi("demo");
      let calls = 0;
      let answer!: (response: Response) => void;
      server.use(
        http.post("/api/auth/logout", () => {
          calls += 1;
          return new Promise<Response>((resolve) => (answer = resolve));
        }),
      );
      const { user } = renderApp("/diary");
      await shell();

      await user.click(logoutButton());
      await user.click(logoutButton());

      expect(logoutButton()).toHaveAttribute("aria-disabled", "true");
      await vi.waitFor(() => expect(answer).toBeDefined());
      answer(new HttpResponse(null, { status: 204 }));
      await loginButton();
      expect(calls).toBe(1);
    });
  });

  describe("losing the session", () => {
    it.each(TABS)(
      "returns from %s to the login screen with the expiry notice",
      async (_name, path) => {
        const api = fakeApi("demo");
        const { user, loadTasks, cached } = renderApp(path);
        await shell();
        api.user = null;

        await act(() => loadTasks().catch(() => undefined));

        expect(screen.getByRole("alert")).toHaveTextContent(EXPIRED);
        expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
        expect(cached()).toEqual([]);

        await logIn(user);
        await vi.waitFor(() => expectTab("Diario", "/diary"));
        expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
      },
    );
  });

  describe("a logout answered after the session changed", () => {
    it.each([
      ["204", () => new HttpResponse(null, { status: 204 })],
      ["500", () => new HttpResponse(null, { status: 500 })],
      ["401", noSession],
    ])("ignores a late %s", async (_status, lateResponse) => {
      const api = fakeApi("demo");
      let answer: ((response: Response) => void) | undefined;
      server.use(
        http.post(
          "/api/auth/logout",
          () => new Promise<Response>((resolve) => (answer = resolve)),
        ),
      );
      const { user, apiClient, loadTasks, cachedTasks } = renderApp("/diary");
      await shell();
      const request = vi.spyOn(apiClient, "request");
      await user.click(logoutButton());
      await vi.waitFor(() => expect(answer).toBeDefined());
      const pendingLogout = request.mock.results[0]!.value as Promise<unknown>;
      const logoutSettled = pendingLogout.catch(() => undefined);
      api.user = null;
      await act(() => loadTasks().catch(() => undefined));
      await logIn(user, "demo2");
      await act(loadTasks);

      answer!(lateResponse());
      await act(() => logoutSettled);

      expectTab("Diario", "/diary");
      // The only alert left is the region of the messages, without any text.
      expect(screen.getByRole("alert")).toBeEmptyDOMElement();
      expect(cachedTasks()).toEqual([[{ title: "Task of demo2" }]]);
    });
  });

  describe("changing user", () => {
    it("keeps nothing of the previous user", async () => {
      fakeApi("demo");
      const { user, loadTasks, cached } = renderApp("/diary");
      await shell();
      await act(loadTasks);
      expect(cached()).toEqual([[{ title: "Task of demo" }]]);

      await user.click(logoutButton());
      await loginButton();
      await logIn(user, "demo2");

      expect(cached()).toEqual([]);
      expect(screen.queryByText("Task of demo")).not.toBeInTheDocument();
    });

    it("discards a response that arrives after the logout", async () => {
      fakeApi("demo");
      let answer: ((response: Response) => void) | undefined;
      server.use(
        http.get(
          "/api/tasks",
          () => new Promise<Response>((resolve) => (answer = resolve)),
        ),
      );
      const { user, loadTasks, cached } = renderApp("/tasks");
      await shell();
      const pending = loadTasks().catch(() => undefined);
      await vi.waitFor(() => expect(answer).toBeDefined());

      await user.click(logoutButton());
      await loginButton();
      answer!(HttpResponse.json([{ title: "Task of demo" }]));
      await act(() => pending);

      expect(cached()).toEqual([]);
      expect(screen.queryByText("Task of demo")).not.toBeInTheDocument();
    });
  });
});
