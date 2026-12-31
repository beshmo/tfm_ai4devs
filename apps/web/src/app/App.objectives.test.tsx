import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { createApiClient } from "../api";
import { server } from "../test/server";
import { App } from "./App";
import { createQueryClient } from "./query-client";

const SAVED = "Objetivo guardado.";

const objective = (number: number, title: string) => ({
  id: `3f6b1c0a-0000-4000-8000-${String(number).padStart(12, "0")}`,
  title,
  description: null,
  measurement: null,
  archived: false,
  counts: { tasks: 0, completed: 0, achievements: 0 },
});

const noSession = () =>
  HttpResponse.json(
    { code: "UNAUTHENTICATED", message: "No session" },
    { status: 401 },
  );

/** A fake API with its own objectives for each user, and a pending creation. */
function fakeApi() {
  const api = {
    user: "demo" as string | null,
    items: {
      demo: [objective(1, "Objective of demo")],
      demo2: [objective(2, "Objective of demo2")],
    } as Record<string, ReturnType<typeof objective>[]>,
    listRequests: 0,
    creations: [] as ((response: Response) => void)[],
  };
  server.use(
    http.get("/api/auth/me", () =>
      api.user ? HttpResponse.json({ username: api.user }) : noSession(),
    ),
    http.post("/api/auth/login", () => {
      api.user = "demo2";
      return HttpResponse.json({ username: api.user });
    }),
    http.post("/api/auth/logout", () => {
      api.user = null;
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("/api/objectives", () => {
      api.listRequests += 1;
      return api.user
        ? HttpResponse.json({ items: api.items[api.user]! })
        : noSession();
    }),
    http.post(
      "/api/objectives",
      () => new Promise<Response>((resolve) => api.creations.push(resolve)),
    ),
  );
  return api;
}

function renderApp() {
  window.history.replaceState(null, "", "/objectives");
  const queryClient = createQueryClient();
  const apiClient = createApiClient({ queryClient });
  render(<App queryClient={queryClient} apiClient={apiClient} />);
  const cached = () =>
    JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((query) => query.state.data),
    );
  return { cached, user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;

const openTab = (user: User, name: string) =>
  user.click(screen.getByRole("link", { name }));
const titles = () =>
  screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);

async function createPending(user: User, api: ReturnType<typeof fakeApi>) {
  await screen.findByText("Objective of demo");
  await user.click(screen.getByRole("button", { name: "+ Nuevo objetivo" }));
  await user.keyboard("Late objective of demo{Enter}");
  await vi.waitFor(() => expect(api.creations).toHaveLength(1));
}

describe("App objectives", () => {
  it("tells that a save ended in another tab and loads the list again on return", async () => {
    const api = fakeApi();
    const { user } = renderApp();
    await createPending(user, api);
    await openTab(user, "Tareas");
    const created = objective(3, "Late objective of demo");
    api.items.demo = [...api.items.demo!, created];

    await act(async () =>
      api.creations[0]!(HttpResponse.json(created, { status: 201 })),
    );

    expect(await screen.findByText(SAVED)).toBeInTheDocument();
    const before = api.listRequests;
    await openTab(user, "Objetivos");

    await vi.waitFor(() =>
      expect(titles()).toEqual(["Objective of demo", "Late objective of demo"]),
    );
    expect(api.listRequests).toBeGreaterThan(before);
  });

  it("tells in another tab that a save failed", async () => {
    const api = fakeApi();
    const { user } = renderApp();
    await createPending(user, api);
    await openTab(user, "Tareas");

    await act(async () =>
      api.creations[0]!(new HttpResponse(null, { status: 500 })),
    );

    expect(await screen.findByText("No se pudo guardar.")).toBeInTheDocument();
  });

  it("keeps nothing of a save answered in the next session", async () => {
    const api = fakeApi();
    const { user, cached } = renderApp();
    await createPending(user, api);
    await user.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await user.type(await screen.findByLabelText("Usuario"), "demo2");
    await user.type(
      screen.getByLabelText("Contraseña"),
      "invented-secret{Enter}",
    );
    await screen.findByRole("navigation");
    await openTab(user, "Objetivos");
    await screen.findByText("Objective of demo2");
    // The next list never arrives: whatever the late answer wrote would stay.
    let reloads = 0;
    server.use(
      http.get("/api/objectives", () => {
        reloads += 1;
        return new Promise<Response>(() => {});
      }),
    );

    await act(async () =>
      api.creations[0]!(
        HttpResponse.json(objective(3, "Late objective of demo"), {
          status: 201,
        }),
      ),
    );
    await vi.waitFor(() => expect(reloads).toBe(1));

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
    expect(cached()).toContain("Objective of demo2");
    expect(cached()).not.toContain("Late objective of demo");
    expect(cached()).not.toContain('"Objective of demo"');
    expect(titles()).toEqual(["Objective of demo2"]);
  });
});
