import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Objective } from "@diario/shared/contracts";
import { HttpResponse, delay, http } from "msw";
import { createRef } from "react";
import { createApiClient } from "../../api";
import { ApiClientContext } from "../../app/api-context";
import { createQueryClient } from "../../app/query-client";
import { ToastHost } from "../../shared/feedback";
import { server } from "../../test/server";
import { ObjectivesPage } from "./ObjectivesPage";

const LOADING = "Cargando…";
const LOAD_FAILED = "No se han podido cargar los datos.";
const EMPTY =
  "Todavía no tienes objetivos. Define los que quieras revisar en tu evaluación: agrupan tus tareas en el «Detalle por objetivo» del informe.";

let nextId = 0;

function objective(values: Partial<Objective> = {}): Objective {
  nextId += 1;
  return {
    id: `3f6b1c0a-0000-4000-8000-${String(nextId).padStart(12, "0")}`,
    title: `Objective ${nextId}`,
    description: null,
    measurement: null,
    archived: false,
    counts: { tasks: 0, completed: 0, achievements: 0 },
    ...values,
  };
}

function listAnswers(resolver: () => Response | Promise<Response>) {
  server.use(http.get("/api/objectives", resolver));
}

const listIs = (items: Objective[]) =>
  listAnswers(() => HttpResponse.json({ items }));

function renderPage() {
  const queryClient = createQueryClient();
  const apiClient = createApiClient({ queryClient });
  const contentRef = createRef<HTMLElement>();
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientContext value={apiClient}>
        <ToastHost contentRef={contentRef}>
          <main ref={contentRef} tabIndex={-1}>
            <ObjectivesPage />
          </main>
        </ToastHost>
      </ApiClientContext>
    </QueryClientProvider>,
  );
  return { queryClient, user: userEvent.setup() };
}

const SAVED = "Objetivo guardado.";

/** A fake API that stores what is written, and records every write. */
function fakeApi(initial: Objective[] = []) {
  const api = {
    items: initial,
    writes: [] as { method: string; id?: string; body: unknown }[],
  };
  server.use(
    http.get("/api/objectives", () => HttpResponse.json({ items: api.items })),
    http.post("/api/objectives", async ({ request }) => {
      const body = (await request.json()) as Partial<Objective>;
      api.writes.push({ method: "POST", body });
      const created = objective(body);
      api.items = [...api.items, created];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.patch("/api/objectives/:id", async ({ request, params }) => {
      const id = String(params.id);
      const body = (await request.json()) as Partial<Objective>;
      api.writes.push({ method: "PATCH", id, body });
      api.items = api.items.map((item) =>
        item.id === id ? { ...item, ...body } : item,
      );
      return HttpResponse.json(api.items.find((item) => item.id === id)!);
    }),
  );
  return api;
}

const apiFailure = (status: number, code: string, details?: unknown) =>
  HttpResponse.json(
    { code, message: "secret API message", details },
    { status },
  );

/** A write that stays pending until the returned function answers it. */
function pendingWrite(method: "post" | "patch", path: string) {
  const writes: ((response: Response) => void)[] = [];
  server.use(
    http[method](
      path,
      () => new Promise<Response>((resolve) => writes.push(resolve)),
    ),
  );
  return {
    writes,
    async answer(response: Response) {
      await vi.waitFor(() => expect(writes).not.toHaveLength(0));
      await act(async () => writes.at(-1)!(response));
    },
  };
}

type User = ReturnType<typeof userEvent.setup>;

const createForm = () => screen.getByRole("form", { name: "Nuevo objetivo" });
const queryCreateForm = () =>
  screen.queryByRole("form", { name: "Nuevo objetivo" });
const field = (form: HTMLElement, label: string) =>
  within(form).getByLabelText(label);
const title = () => field(createForm(), "Título");
const description = () => field(createForm(), "Descripción");
const measurement = () => field(createForm(), "Cómo se mide");
const saveButton = (form: HTMLElement) =>
  within(form).getByRole("button", { name: "Guardar" });
const cancelButton = (form: HTMLElement) =>
  within(form).getByRole("button", { name: "Cancelar" });
/** The text of the message of a failed save. */
const failureMessage = () =>
  screen.findByText(/^No se pudo guardar/, { selector: '[role="alert"] > p' });

async function openCreateForm(user: User) {
  await user.click(newButton());
  return createForm();
}

const editButton = (name: string) =>
  screen.getByRole("button", { name: `Editar: ${name}` });
const queryEditButton = (name: string) =>
  screen.queryByRole("button", { name: `Editar: ${name}` });
const editForm = (name: string) =>
  screen.getByRole("form", { name: `Editar: ${name}` });
const queryEditForm = (name: string) =>
  screen.queryByRole("form", { name: `Editar: ${name}` });

async function openEditForm(user: User, name: string) {
  await user.click(
    await screen.findByRole("button", { name: `Editar: ${name}` }),
  );
  return editForm(name);
}

async function retype(user: User, input: HTMLElement, text: string) {
  await user.clear(input);
  if (text) await user.type(input, text);
}

const heading = () =>
  screen.getByRole("heading", { level: 2, name: "Objetivos" });

const newButton = () =>
  screen.getByRole("button", { name: "+ Nuevo objetivo" });
const cards = () => screen.findAllByRole("listitem");

describe("ObjectivesPage", () => {
  describe("cards", () => {
    it("shows the texts and counters of each objective, in the order of the API", async () => {
      listIs([
        objective({
          title: "Second by name",
          description: "Improve the pipeline",
          measurement: "Deploys per week",
          counts: { tasks: 3, completed: 1, achievements: 2 },
        }),
        objective({ title: "First by name" }),
      ]);

      renderPage();

      const [first, second] = await cards();
      const card = within(first!);
      expect(
        card.getByRole("heading", { level: 3, name: "Second by name" }),
      ).toBeInTheDocument();
      expect(card.getByText("Improve the pipeline")).toBeInTheDocument();
      expect(card.getByRole("term")).toHaveTextContent("Cómo se mide");
      expect(card.getByRole("definition")).toHaveTextContent(
        "Deploys per week",
      );
      expect(
        card.getByText("3 tareas · 1 completada · 2 logros"),
      ).toBeInTheDocument();
      expect(within(second!).getByRole("heading")).toHaveTextContent(
        "First by name",
      );
      expect(screen.getByRole("list")).toHaveAttribute("role", "list");
      expect(
        screen.getByRole("group", { name: "Lista de objetivos" }),
      ).toContainElement(screen.getByRole("list"));
    });

    it("uses the singular only for one", async () => {
      listIs([
        objective({ counts: { tasks: 1, completed: 0, achievements: 1 } }),
      ]);

      renderPage();

      expect(
        await screen.findByText("1 tarea · 0 completadas · 1 logro"),
      ).toBeInTheDocument();
    });

    it("shows only the title and counters without optional texts", async () => {
      listIs([objective({ title: "Bare" })]);

      renderPage();

      const [card] = await cards();
      expect(card).toHaveTextContent(
        /^Bare\s*0 tareas · 0 completadas · 0 logros/,
      );
      expect(screen.queryByText("Cómo se mide")).not.toBeInTheDocument();
      expect(screen.queryByText("Archivado")).not.toBeInTheDocument();
    });

    it("shows markup as literal text, with its line breaks", async () => {
      const description = "<img src=x onerror=alert(1)>\nsecond line";
      listIs([objective({ description })]);

      renderPage();

      const [card] = await cards();
      expect(
        within(card!).getByText(description, {
          normalizer: (text) => text,
        }),
      ).toHaveClass("objective-text");
      expect(screen.queryByRole("img")).not.toBeInTheDocument();
    });

    it("marks an archived objective", async () => {
      listIs([objective({ archived: true })]);

      renderPage();

      const [card] = await cards();
      expect(within(card!).getByText("Archivado")).toBeInTheDocument();
    });
  });

  describe("states", () => {
    it("says what objectives are for when there are none", async () => {
      listIs([]);

      renderPage();

      expect(await screen.findByText(EMPTY)).toBeInTheDocument();
      expect(screen.queryByRole("list")).not.toBeInTheDocument();
      expect(newButton()).toBeInTheDocument();
    });

    it("is not empty with only archived objectives", async () => {
      listIs([objective({ archived: true })]);

      renderPage();

      await cards();
      expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
      expect(newButton()).toBeInTheDocument();
    });

    it("shows the loading notice, not the empty state, while waiting", async () => {
      listAnswers(async () => {
        await delay("infinite");
        return HttpResponse.json({ items: [] });
      });

      renderPage();

      // The regions of the messages are also statuses.
      expect(screen.getByText(LOADING)).toHaveAttribute("role", "status");
      expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
      expect(newButton()).toBeInTheDocument();
    });

    it.each([
      ["a server error", () => new HttpResponse(null, { status: 500 })],
      ["a network failure", () => HttpResponse.error()],
      [
        "an answer outside the contract",
        () => HttpResponse.json({ items: [{ title: "Broken" }] }),
      ],
    ])(
      "shows a load error, not the empty state, on %s",
      async (_case, answer) => {
        listAnswers(answer);

        renderPage();

        expect(await screen.findByText(LOAD_FAILED)).toBeInTheDocument();
        expect(
          screen.getByRole("button", { name: "Reintentar" }),
        ).toBeInTheDocument();
        expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
        expect(screen.queryByRole("list")).not.toBeInTheDocument();
        expect(newButton()).toBeInTheDocument();
      },
    );
  });

  describe("creating", () => {
    it("saves the three texts and shows the new card", async () => {
      const api = fakeApi([objective({ title: "Existing" })]);
      const { user } = renderPage();
      await cards();

      const form = await openCreateForm(user);
      await user.type(title(), "  New one  ");
      await user.type(description(), "What it is");
      await user.type(measurement(), "How much");
      await user.click(saveButton(form));

      expect(await screen.findByText(SAVED)).toBeInTheDocument();
      await vi.waitFor(() => expect(queryCreateForm()).not.toBeInTheDocument());
      expect(api.writes).toEqual([
        {
          method: "POST",
          body: {
            title: "New one",
            description: "What it is",
            measurement: "How much",
          },
        },
      ]);
      const card = within((await cards())[1]!);
      expect(card.getByRole("heading")).toHaveTextContent("New one");
      expect(card.getByText("What it is")).toBeInTheDocument();
      expect(card.getByText("How much")).toBeInTheDocument();
    });

    it("replaces the empty state with the first card", async () => {
      fakeApi();
      const { user } = renderPage();
      await screen.findByText(EMPTY);

      const form = await openCreateForm(user);
      await user.type(title(), "Only a title{Enter}");

      expect(await screen.findByText(SAVED)).toBeInTheDocument();
      expect(await cards()).toHaveLength(1);
      expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
      expect(screen.queryByText("Cómo se mide")).not.toBeInTheDocument();
      expect(form).not.toBeInTheDocument();
    });

    it("works with a load error", async () => {
      const api = fakeApi();
      server.use(
        http.get(
          "/api/objectives",
          () => new HttpResponse(null, { status: 500 }),
          { once: true },
        ),
      );
      const { user } = renderPage();
      await screen.findByText(LOAD_FAILED);

      await openCreateForm(user);
      await user.type(title(), "After the error{Enter}");

      expect(await cards()).toHaveLength(1);
      expect(screen.queryByText(LOAD_FAILED)).not.toBeInTheDocument();
      expect(api.writes).toHaveLength(1);
    });

    it("shows the new objective although the first load was still pending", async () => {
      fakeApi();
      let answer: ((response: Response) => void) | undefined;
      server.use(
        http.get(
          "/api/objectives",
          () => new Promise<Response>((resolve) => (answer = resolve)),
          { once: true },
        ),
      );
      const { user } = renderPage();
      await vi.waitFor(() => expect(answer).toBeDefined());

      await openCreateForm(user);
      await user.type(title(), "During the load{Enter}");

      expect(await cards()).toHaveLength(1);
      await act(async () => answer!(HttpResponse.json({ items: [] })));
      expect(screen.getAllByRole("listitem")).toHaveLength(1);
      expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
    });

    it("requires a title", async () => {
      const api = fakeApi();
      const { user } = renderPage();
      const form = await openCreateForm(user);
      await user.type(title(), "   ");
      await user.type(description(), "Something");

      await user.click(saveButton(form));

      const error = within(form).getByRole("alert");
      expect(error).toHaveTextContent("Escribe un título.");
      expect(title()).toHaveAttribute("aria-invalid", "true");
      expect(title()).toHaveAttribute("aria-describedby", error.id);
      expect(title()).toHaveFocus();
      expect(api.writes).toEqual([]);
      expect(screen.queryByText(/^No se pudo guardar/)).not.toBeInTheDocument();
    });

    it("announces the same field error again", async () => {
      fakeApi();
      const { user } = renderPage();
      const form = await openCreateForm(user);
      await user.keyboard("{Enter}");
      const first = within(form).getByRole("alert");

      await user.keyboard("{Enter}");

      const second = within(form).getByRole("alert");
      expect(second).toHaveTextContent("Escribe un título.");
      expect(second).not.toBe(first);
      expect(title()).toHaveAttribute("aria-describedby", second.id);
    });

    it("keeps a pasted title over the limit whole and rejects it", async () => {
      const api = fakeApi();
      const { user } = renderPage();
      const form = await openCreateForm(user);
      const long = "a".repeat(201);
      await user.paste(long);

      await user.click(saveButton(form));

      expect(title()).toHaveValue(long);
      expect(within(form).getByRole("alert")).toHaveTextContent(
        "El título no puede tener más de 200 caracteres.",
      );
      expect(title()).toHaveFocus();
      expect(api.writes).toEqual([]);
    });

    it("can be done with the keyboard only", async () => {
      const api = fakeApi();
      const { user } = renderPage();
      await screen.findByText(EMPTY);

      newButton().focus();
      await user.keyboard("{Enter}");
      expect(title()).toHaveFocus();
      expect(
        screen.queryByRole("button", { name: "+ Nuevo objetivo" }),
      ).not.toBeInTheDocument();
      await user.keyboard("Typed");
      await user.tab();
      expect(description()).toHaveFocus();
      await user.keyboard("one{Enter}two");
      await user.tab();
      expect(measurement()).toHaveFocus();
      await user.keyboard("three{Enter}four");
      await user.tab();
      expect(saveButton(createForm())).toHaveFocus();
      expect(api.writes).toEqual([]);
      await user.keyboard("{Enter}");

      await vi.waitFor(() => expect(queryCreateForm()).not.toBeInTheDocument());
      expect(api.writes[0]!.body).toEqual({
        title: "Typed",
        description: "one\ntwo",
        measurement: "three\nfour",
      });
      expect(newButton()).toHaveFocus();
    });

    it("returns the focus on cancel, sending nothing, and does not close on Escape", async () => {
      const api = fakeApi();
      const { user } = renderPage();
      const form = await openCreateForm(user);
      await user.type(title(), "Discarded");

      await user.keyboard("{Escape}");
      expect(title()).toHaveValue("Discarded");

      await user.click(cancelButton(form));

      expect(queryCreateForm()).not.toBeInTheDocument();
      expect(newButton()).toHaveFocus();
      expect(api.writes).toEqual([]);
      await openCreateForm(user);
      expect(title()).toHaveValue("");
    });

    it.each([
      [
        "a server error",
        () => apiFailure(500, "INTERNAL_ERROR"),
        "No se pudo guardar.",
      ],
      ["a network failure", () => HttpResponse.error(), "No se pudo guardar."],
      [
        "a wrong device date",
        () => apiFailure(400, "CLIENT_DATE_INVALID"),
        "No se pudo guardar: la fecha de tu dispositivo no es correcta.",
      ],
    ])(
      "keeps what was typed after %s and can try again",
      async (_case, failure, message) => {
        const api = fakeApi();
        server.use(http.post("/api/objectives", failure, { once: true }));
        const { user } = renderPage();
        const form = await openCreateForm(user);
        await user.type(title(), "Kept");
        await user.type(description(), "Also kept");

        await user.click(saveButton(form));

        expect(await failureMessage()).toHaveTextContent(message);
        expect(screen.queryByText(/secret/)).not.toBeInTheDocument();
        expect(title()).toHaveValue("Kept");
        expect(description()).toHaveValue("Also kept");

        await vi.waitFor(() =>
          expect(saveButton(form)).not.toHaveAttribute("aria-disabled"),
        );
        await user.click(saveButton(form));

        expect(await screen.findByText(SAVED)).toBeInTheDocument();
        expect(api.writes).toHaveLength(1);
      },
    );

    it("marks a field rejected by the server and focuses it", async () => {
      fakeApi();
      server.use(
        http.post("/api/objectives", () =>
          apiFailure(400, "VALIDATION_FAILED", [
            { path: "description", message: "secret detail" },
          ]),
        ),
      );
      const { user } = renderPage();
      const form = await openCreateForm(user);
      await user.type(title(), "Title");
      await user.type(description(), "Rejected");

      await user.click(saveButton(form));

      expect(
        await within(form).findByText("Este texto no es válido."),
      ).toHaveAttribute("role", "alert");
      expect(description()).toHaveAttribute("aria-invalid", "true");
      expect(description()).toHaveFocus();
      expect(await failureMessage()).toHaveTextContent(
        "No se pudo guardar: revisa los campos marcados.",
      );
      expect(screen.queryByText(/secret/)).not.toBeInTheDocument();
    });

    it("sends one request for two submissions before the next render", async () => {
      fakeApi();
      const post = pendingWrite("post", "/api/objectives");
      const { user } = renderPage();
      const form = await openCreateForm(user);
      await user.type(title(), "Once");

      act(() => {
        fireEvent.submit(form);
        fireEvent.submit(form);
      });

      await post.answer(HttpResponse.json({}, { status: 201 }));
      await vi.waitFor(() => expect(form).not.toBeInTheDocument());
      expect(post.writes).toHaveLength(1);
    });

    it("leaves a focus in another form when the server rejects a field", async () => {
      fakeApi([objective({ title: "Ship" })]);
      const post = pendingWrite("post", "/api/objectives");
      const { user } = renderPage();
      await cards();
      const creation = await openCreateForm(user);
      await user.type(title(), "Title{Enter}");
      const edition = await openEditForm(user, "Ship");

      await post.answer(
        apiFailure(400, "VALIDATION_FAILED", [{ path: "description" }]),
      );

      expect(
        await within(creation).findByText("Este texto no es válido."),
      ).toBeInTheDocument();
      expect(field(edition, "Título")).toHaveFocus();
    });

    it("sends one request and admits no changes while saving", async () => {
      fakeApi();
      const post = pendingWrite("post", "/api/objectives");
      const { user } = renderPage();
      const form = await openCreateForm(user);
      await user.type(title(), "Slow");
      const button = saveButton(form);
      button.focus();

      await user.keyboard("{Enter}");
      await user.keyboard("{Enter}");

      expect(button).toHaveTextContent("Guardando…");
      expect(button).toHaveAttribute("aria-disabled", "true");
      expect(button).toBeEnabled();
      expect(button).toHaveFocus();
      for (const input of [title(), description(), measurement()]) {
        expect(input).toHaveAttribute("readonly");
      }
      expect(cancelButton(form)).toHaveAttribute("aria-disabled", "true");
      await user.click(cancelButton(form));
      expect(form).toBeInTheDocument();

      await post.answer(HttpResponse.json({}, { status: 201 }));

      await vi.waitFor(() => expect(form).not.toBeInTheDocument());
      expect(post.writes).toHaveLength(1);
    });
  });

  describe("editing", () => {
    const full = () =>
      objective({
        title: "Ship",
        description: "Old description",
        measurement: "Old measurement",
      });

    it("completes an objective that only had a title", async () => {
      const bare = objective({ title: "Bare" });
      const api = fakeApi([bare]);
      const { user } = renderPage();

      const form = await openEditForm(user, "Bare");
      expect(field(form, "Título")).toHaveValue("Bare");
      expect(field(form, "Título")).toHaveFocus();
      expect(field(form, "Descripción")).toHaveValue("");
      expect(queryEditButton("Bare")).not.toBeInTheDocument();
      await user.type(field(form, "Descripción"), "What");
      await user.type(field(form, "Cómo se mide"), "How");
      await user.click(saveButton(form));

      expect(await screen.findByText(SAVED)).toBeInTheDocument();
      await vi.waitFor(() => expect(form).not.toBeInTheDocument());
      expect(api.writes).toEqual([
        {
          method: "PATCH",
          id: bare.id,
          body: { description: "What", measurement: "How" },
        },
      ]);
      expect(screen.getByText("What")).toBeInTheDocument();
      expect(screen.getByText("How")).toBeInTheDocument();
    });

    it("sends only the changed field", async () => {
      const api = fakeApi([full()]);
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");

      await retype(user, field(form, "Título"), "Deliver");
      await user.click(saveButton(form));

      await vi.waitFor(() => expect(form).not.toBeInTheDocument());
      expect(api.writes[0]!.body).toEqual({ title: "Deliver" });
      expect(editButton("Deliver")).toBeInTheDocument();
      expect(screen.getByText("Old description")).toBeInTheDocument();
      expect(screen.getByText("Old measurement")).toBeInTheDocument();
    });

    it("sends an emptied text as null", async () => {
      const api = fakeApi([full()]);
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");

      await retype(user, field(form, "Descripción"), "");
      await user.click(saveButton(form));

      await vi.waitFor(() => expect(form).not.toBeInTheDocument());
      expect(api.writes[0]!.body).toEqual({ description: null });
      expect(screen.queryByText("Old description")).not.toBeInTheDocument();
    });

    it("closes without a request when nothing changed", async () => {
      const api = fakeApi([full()]);
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");

      await user.click(saveButton(form));

      expect(queryEditForm("Ship")).not.toBeInTheDocument();
      expect(editButton("Ship")).toHaveFocus();
      expect(api.writes).toEqual([]);
      expect(screen.queryByText(SAVED)).not.toBeInTheDocument();
    });

    it("requires a title", async () => {
      const api = fakeApi([full()]);
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");

      await retype(user, field(form, "Título"), "");
      await user.click(saveButton(form));

      expect(within(form).getByRole("alert")).toHaveTextContent(
        "Escribe un título.",
      );
      expect(field(form, "Título")).toHaveFocus();
      expect(api.writes).toEqual([]);
    });

    it("discards the changes on cancel", async () => {
      const api = fakeApi([full()]);
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");
      await retype(user, field(form, "Título"), "Discarded");

      await user.click(cancelButton(form));

      expect(editButton("Ship")).toHaveFocus();
      expect(api.writes).toEqual([]);
      const reopened = await openEditForm(user, "Ship");
      expect(field(reopened, "Título")).toHaveValue("Ship");
    });

    it("reloads after a failed save that was stored, and can send the original back (#52)", async () => {
      const api = fakeApi([full()]);
      server.use(
        http.patch(
          "/api/objectives/:id",
          async ({ request }) => {
            const body = (await request.json()) as Partial<Objective>;
            api.items = [{ ...api.items[0]!, ...body }];
            return apiFailure(500, "INTERNAL_ERROR");
          },
          { once: true },
        ),
      );
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");
      await retype(user, field(form, "Título"), "Stored anyway");

      await user.click(saveButton(form));

      expect(await failureMessage()).toHaveTextContent("No se pudo guardar.");
      await vi.waitFor(() =>
        expect(editForm("Stored anyway")).toBeInTheDocument(),
      );
      expect(field(form, "Título")).toHaveValue("Stored anyway");
      await user.click(cancelButton(form));
      expect(editButton("Stored anyway")).toHaveFocus();
      expect(
        screen.getByRole("heading", { level: 3, name: "Stored anyway" }),
      ).toBeInTheDocument();
    });

    it("sends again the fields of a failed attempt that match the original", async () => {
      const api = fakeApi([full()]);
      server.use(
        http.patch(
          "/api/objectives/:id",
          () => apiFailure(500, "INTERNAL_ERROR"),
          { once: true },
        ),
      );
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");
      await retype(user, field(form, "Título"), "Attempt");
      await user.click(saveButton(form));
      await failureMessage();
      await vi.waitFor(() =>
        expect(saveButton(form)).not.toHaveAttribute("aria-disabled"),
      );

      await retype(user, field(form, "Título"), "Ship");
      await user.click(saveButton(form));

      await vi.waitFor(() => expect(form).not.toBeInTheDocument());
      expect(api.writes).toEqual([
        { method: "PATCH", id: api.items[0]!.id, body: { title: "Ship" } },
      ]);
    });

    it("stays saving, with the message, until the list is reloaded", async () => {
      fakeApi([full()]);
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");
      let answer: ((response: Response) => void) | undefined;
      server.use(
        http.get(
          "/api/objectives",
          () => new Promise<Response>((resolve) => (answer = resolve)),
          { once: true },
        ),
      );
      await retype(user, field(form, "Título"), "Deliver");

      await user.click(saveButton(form));

      expect(await screen.findByText(SAVED)).toBeInTheDocument();
      await vi.waitFor(() => expect(answer).toBeDefined());
      expect(form).toBeInTheDocument();
      expect(within(form).getByRole("button", { name: "Guardando…" })).toBe(
        document.activeElement,
      );
      expect(
        screen.queryByRole("heading", { level: 3 }),
      ).not.toBeInTheDocument();

      await act(async () =>
        answer!(
          HttpResponse.json({ items: [{ ...full(), title: "Deliver" }] }),
        ),
      );

      await vi.waitFor(() => expect(form).not.toBeInTheDocument());
      expect(editButton("Deliver")).toBeInTheDocument();
    });

    it("closes and shows the load error when the reload fails", async () => {
      fakeApi([full()]);
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");
      server.use(
        http.get(
          "/api/objectives",
          () => new HttpResponse(null, { status: 500 }),
          { once: true },
        ),
      );
      await retype(user, field(form, "Título"), "Deliver");

      await user.click(saveButton(form));

      await vi.waitFor(() => expect(form).not.toBeInTheDocument());
      expect(screen.getByText(SAVED)).toBeInTheDocument();
      expect(screen.getByText(LOAD_FAILED)).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Reintentar" }),
      ).toBeInTheDocument();
    });

    it.each([
      [
        "succeeds",
        () =>
          HttpResponse.json({ items: [objective({ title: "Other data" })] }),
      ],
      ["fails", () => new HttpResponse(null, { status: 500 })],
    ])("keeps what was typed when a reload %s", async (_case, answer) => {
      const stored = full();
      fakeApi([stored]);
      const { user, queryClient } = renderPage();
      const form = await openEditForm(user, "Ship");
      await user.type(field(form, "Descripción"), " and more");
      server.use(
        http.get("/api/objectives", async () => {
          const response = answer();
          if (!response.ok) return response;
          return HttpResponse.json({
            items: [{ ...stored, description: "Changed elsewhere" }],
          });
        }),
      );

      await act(() => queryClient.refetchQueries());

      expect(form).toBeInTheDocument();
      expect(field(form, "Descripción")).toHaveValue(
        "Old description and more",
      );
    });

    it("keeps another form open, with its text, when one is saved", async () => {
      fakeApi([full(), objective({ title: "Other" })]);
      const { user } = renderPage();
      const edition = await openEditForm(user, "Ship");
      const other = await openEditForm(user, "Other");
      await user.type(field(other, "Descripción"), "Half written");
      const creation = await openCreateForm(user);
      await user.type(title(), "Also half written");
      await retype(user, field(edition, "Título"), "Deliver");

      await user.click(saveButton(edition));

      await vi.waitFor(() => expect(edition).not.toBeInTheDocument());
      expect(field(other, "Descripción")).toHaveValue("Half written");
      expect(title()).toHaveValue("Also half written");
      expect(creation).toBeInTheDocument();
    });

    it("keeps the failure in its form when another save succeeds", async () => {
      const first = full();
      fakeApi([first, objective({ title: "Other" })]);
      server.use(
        http.patch(
          "/api/objectives/:id",
          () => apiFailure(500, "INTERNAL_ERROR"),
          { once: true },
        ),
      );
      const { user } = renderPage();
      const failed = await openEditForm(user, "Ship");
      const other = await openEditForm(user, "Other");
      await user.type(field(failed, "Título"), " it{Enter}");
      const inForm = await within(failed).findByText("No se pudo guardar.");
      // The message already announces it.
      expect(within(failed).queryByRole("alert")).not.toBeInTheDocument();

      await user.type(field(other, "Título"), " one{Enter}");
      await vi.waitFor(() => expect(other).not.toBeInTheDocument());

      expect(screen.getByText(SAVED)).toBeInTheDocument();
      expect(inForm).toBeInTheDocument();
    });

    it("removes the failure of a form when it is submitted again", async () => {
      fakeApi([full()]);
      server.use(
        http.patch(
          "/api/objectives/:id",
          () => apiFailure(500, "INTERNAL_ERROR"),
          { once: true },
        ),
      );
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");
      await user.type(field(form, "Título"), " it{Enter}");
      await within(form).findByText("No se pudo guardar.");

      await retype(user, field(form, "Título"), "");
      await user.click(saveButton(form));

      expect(
        within(form).queryByText("No se pudo guardar."),
      ).not.toBeInTheDocument();
    });

    it("brings the focused button into view when its save fails", async () => {
      // jsdom has no scrolling.
      const scrolled = vi.fn();
      HTMLElement.prototype.scrollIntoView = function (options) {
        scrolled(this, options);
      };
      onTestFinished(() => {
        Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
      });
      fakeApi([full()]);
      const patch = pendingWrite("patch", "/api/objectives/:id");
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");
      await user.type(field(form, "Título"), " it");
      const button = saveButton(form);
      await user.click(button);

      await patch.answer(apiFailure(500, "INTERNAL_ERROR"));
      await within(form).findByText("No se pudo guardar.");

      expect(scrolled).toHaveBeenCalledWith(button, { block: "nearest" });
    });

    it("does not scroll to a focus outside the form when its save fails", async () => {
      // jsdom has no scrolling.
      const scrolled = vi.fn();
      HTMLElement.prototype.scrollIntoView = scrolled;
      onTestFinished(() => {
        Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
      });
      fakeApi([full()]);
      const patch = pendingWrite("patch", "/api/objectives/:id");
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");
      await user.type(field(form, "Título"), " it{Enter}");
      const outside = screen.getByRole("button", { name: "+ Nuevo objetivo" });
      act(() => outside.focus());

      await patch.answer(apiFailure(500, "INTERNAL_ERROR"));
      await within(form).findByText("No se pudo guardar.");

      expect(outside).toHaveFocus();
      expect(scrolled).not.toHaveBeenCalled();
    });

    it("returns the focus to its own card after saving", async () => {
      fakeApi([full(), objective({ title: "Other" })]);
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");

      await user.type(field(form, "Título"), " it{Enter}");

      await vi.waitFor(() => expect(form).not.toBeInTheDocument());
      expect(editButton("Ship it")).toHaveFocus();
    });

    it("does not move a focus that is in another form", async () => {
      fakeApi([full()]);
      const patch = pendingWrite("patch", "/api/objectives/:id");
      const { user } = renderPage();
      const form = await openEditForm(user, "Ship");
      await user.type(field(form, "Título"), " it{Enter}");
      await openCreateForm(user);

      await patch.answer(HttpResponse.json({}));

      await vi.waitFor(() => expect(form).not.toBeInTheDocument());
      expect(title()).toHaveFocus();
    });

    it.each([
      ["with other cards", [objective({ title: "Other" })]],
      ["that was the only one", []],
    ])(
      "removes a card %s that no longer exists and focuses the heading",
      async (_case, others) => {
        const gone = full();
        const api = fakeApi([gone, ...others]);
        server.use(
          http.patch("/api/objectives/:id", () => {
            api.items = others;
            return apiFailure(404, "NOT_FOUND");
          }),
        );
        const { user } = renderPage();
        const form = await openEditForm(user, "Ship");

        await user.type(field(form, "Título"), " it{Enter}");

        expect(await failureMessage()).toHaveTextContent(
          "No se pudo guardar: este objetivo ya no existe.",
        );
        await vi.waitFor(() => expect(form).not.toBeInTheDocument());
        expect(queryEditButton("Ship")).not.toBeInTheDocument();
        expect(heading()).toHaveFocus();
      },
    );
  });
});
