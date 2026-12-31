import {
  QueryClient,
  QueryClientProvider,
  keepPreviousData,
  useQuery,
} from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Profiler, useState } from "react";
import { QueryView } from ".";

const LOADING = "Cargando…";
const LOAD_FAILED = "No se han podido cargar los datos.";
const EMPTY = "fake nothing yet";
const LABEL = "fake item list";

interface Answer {
  resolve(items: string[]): void;
  reject(error: Error): void;
}

function renderView() {
  const answers: Answer[] = [];
  const queryFn = vi.fn(
    () =>
      new Promise<string[]>((resolve, reject) =>
        answers.push({ resolve, reject }),
      ),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  // The text of every commit, not only of the last one.
  const commits: string[] = [];

  function View() {
    const query = useQuery({ queryKey: ["items"], queryFn });
    return (
      <QueryView
        query={query}
        isEmpty={(items) => items.length === 0}
        emptyText={EMPTY}
        label={LABEL}
      >
        {(items) => (
          <>
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <input aria-label="note" />
          </>
        )}
      </QueryView>
    );
  }

  render(
    <Profiler
      id="view"
      onRender={() => commits.push(document.body.textContent)}
    >
      <QueryClientProvider client={queryClient}>
        <View />
      </QueryClientProvider>
    </Profiler>,
  );

  async function answer(index: number) {
    await vi.waitFor(() => expect(answers.length).toBeGreaterThan(index));
    return answers[index]!;
  }

  return {
    queryFn,
    commits,
    user: userEvent.setup(),
    async succeed(index: number, items: string[]) {
      const pending = await answer(index);
      act(() => pending.resolve(items));
    },
    async fail(index: number) {
      const pending = await answer(index);
      act(() => pending.reject(new Error("boom")));
    },
    reload: () => act(() => void queryClient.refetchQueries()),
  };
}

const retryButton = () => screen.getByRole("button", { name: "Reintentar" });
const items = () =>
  screen.queryAllByRole("listitem").map((li) => li.textContent);

const zone = () => screen.getByRole("group", { name: LABEL });

function expectOnlyError() {
  expect(screen.getByRole("alert")).toHaveTextContent(LOAD_FAILED);
  expect(retryButton()).toBeInTheDocument();
  expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
  expect(screen.queryByRole("list")).not.toBeInTheDocument();
  expect(screen.queryByText(LOADING)).not.toBeInTheDocument();
}

describe("QueryView", () => {
  it("shows only the loading notice until the answer arrives", async () => {
    const view = renderView();

    expect(screen.getByRole("status")).toHaveTextContent(LOADING);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    const beforeAnswer = [...view.commits];
    await view.succeed(0, ["first"]);
    await screen.findByRole("list");

    expect(beforeAnswer).not.toHaveLength(0);
    expect(new Set(beforeAnswer)).toEqual(new Set([LOADING]));
    expect(view.commits.join()).not.toContain(EMPTY);
  });

  it("shows only the items of an answer with items", async () => {
    const view = renderView();

    await view.succeed(0, ["first", "second"]);

    await vi.waitFor(() => expect(items()).toEqual(["first", "second"]));
    expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
    expect(screen.queryByText(LOADING)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows only the empty state for an answer without items", async () => {
    const view = renderView();

    await view.succeed(0, []);

    expect(await screen.findByText(EMPTY)).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByText(LOADING)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["the items", ["first"], () => screen.findByRole("list")],
    ["the empty state", [], () => screen.findByText(EMPTY)],
  ])(
    "shows the error of a first load and, after retrying, %s",
    async (_case, recovered, expected) => {
      const view = renderView();
      await view.fail(0);
      await screen.findByRole("alert");
      expectOnlyError();

      await view.user.click(retryButton());

      expect(await screen.findByText(LOADING)).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      await view.succeed(1, recovered);
      expect(await expected()).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    },
  );

  it("keeps the data and what was typed when a reload fails", async () => {
    const view = renderView();
    await view.succeed(0, ["first"]);
    const note = await screen.findByLabelText("note");
    await view.user.type(note, "half written");

    view.reload();
    await view.fail(1);

    expect(await screen.findByRole("alert")).toHaveTextContent(LOAD_FAILED);
    expect(retryButton()).toBeInTheDocument();
    expect(items()).toEqual(["first"]);
    expect(screen.getByLabelText("note")).toBe(note);
    expect(note).toHaveValue("half written");

    await view.user.click(retryButton());
    await view.succeed(2, ["first"]);

    await vi.waitFor(() =>
      expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
    );
    expect(screen.getByLabelText("note")).toBe(note);
    expect(note).toHaveValue("half written");
  });

  it("shows only the error when a reload fails after an empty answer", async () => {
    const view = renderView();
    await view.succeed(0, []);
    await screen.findByText(EMPTY);

    view.reload();
    await view.fail(1);

    await screen.findByRole("alert");
    expectOnlyError();
  });

  it("marks the retry button as busy and keeps the focus while reloading", async () => {
    const view = renderView();
    await view.succeed(0, ["first"]);
    const note = await screen.findByLabelText("note");
    await view.user.type(note, "half written");
    view.reload();
    await view.fail(1);
    const alert = await screen.findByRole("alert");
    const button = retryButton();
    expect(button).not.toHaveAttribute("aria-disabled");

    button.focus();
    await view.user.keyboard("{Enter}");

    await vi.waitFor(() =>
      expect(button).toHaveAttribute("aria-disabled", "true"),
    );
    expect(button).toBeEnabled();
    expect(button).toHaveFocus();
    // No new failure yet: the alert is not inserted, so not announced, again.
    expect(screen.getByRole("alert")).toBe(alert);

    await view.fail(2);

    await vi.waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
    expect(retryButton()).toBe(button);
    expect(button).toHaveFocus();
    expect(screen.getByLabelText("note")).toBe(note);
    expect(note).toHaveValue("half written");
  });

  it("inserts the alert again when a retry fails too", async () => {
    const view = renderView();
    await view.succeed(0, ["first"]);
    const note = await screen.findByLabelText("note");
    view.reload();
    await view.fail(1);
    const firstAlert = await screen.findByRole("alert");
    const button = retryButton();

    await view.user.click(button);
    await view.fail(2);

    await vi.waitFor(() =>
      expect(screen.getByRole("alert")).not.toBe(firstAlert),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(LOAD_FAILED);
    expect(retryButton()).toBe(button);
    expect(button).toHaveFocus();
    expect(screen.getByLabelText("note")).toBe(note);
  });

  it("shows loading, not empty, while an empty previous answer stands in", async () => {
    const answers: ((items: string[]) => void)[] = [];
    const commits: string[] = [];
    const queryClient = new QueryClient();

    function View() {
      const [filter, setFilter] = useState("none");
      const query = useQuery({
        queryKey: ["items", filter],
        queryFn: () =>
          new Promise<string[]>((resolve) => answers.push(resolve)),
        placeholderData: keepPreviousData,
      });
      return (
        <>
          <button type="button" onClick={() => setFilter("some")}>
            filter
          </button>
          <QueryView
            query={query}
            isEmpty={(items) => items.length === 0}
            emptyText={EMPTY}
            label={LABEL}
          >
            {(items) => <p>{items.join()}</p>}
          </QueryView>
        </>
      );
    }

    render(
      <Profiler
        id="view"
        onRender={() => commits.push(document.body.textContent)}
      >
        <QueryClientProvider client={queryClient}>
          <View />
        </QueryClientProvider>
      </Profiler>,
    );
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    act(() => answers[0]!([]));
    await screen.findByText(EMPTY);
    commits.length = 0;

    await userEvent.click(screen.getByRole("button", { name: "filter" }));

    await vi.waitFor(() => expect(answers).toHaveLength(2));
    expect(screen.getByRole("status")).toHaveTextContent(LOADING);
    expect(commits.join()).not.toContain(EMPTY);
    act(() => answers[1]!(["second"]));
    expect(await screen.findByText("second")).toBeInTheDocument();
  });

  it("shows loading, not empty, for an empty placeholder", () => {
    const queryClient = new QueryClient();

    function View() {
      const query = useQuery({
        queryKey: ["items"],
        queryFn: () => new Promise<string[]>(() => {}),
        placeholderData: [],
      });
      return (
        <QueryView
          query={query}
          isEmpty={(items) => items.length === 0}
          emptyText={EMPTY}
          label={LABEL}
        >
          {() => null}
        </QueryView>
      );
    }

    render(
      <QueryClientProvider client={queryClient}>
        <View />
      </QueryClientProvider>,
    );

    expect(screen.getByRole("status")).toHaveTextContent(LOADING);
    expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
  });

  it("retries with the keyboard, once for two presses in a row", async () => {
    const view = renderView();
    await view.succeed(0, ["first"]);
    await screen.findByRole("list");
    view.reload();
    await view.fail(1);
    await screen.findByRole("alert");
    expect(view.queryFn).toHaveBeenCalledTimes(2);

    retryButton().focus();
    await view.user.keyboard("{Enter}");
    await view.user.keyboard("{Enter}");

    expect(view.queryFn).toHaveBeenCalledTimes(3);
  });

  it("is a group named by its label", () => {
    renderView();

    expect(zone()).toContainElement(screen.getByRole("status"));
  });

  it.each([
    ["the items", ["first"], () => screen.findByRole("list")],
    ["the empty state", [], () => screen.findByText(EMPTY)],
  ])(
    "keeps the focus of the retry button in the zone, down to %s",
    async (_case, recovered, expected) => {
      const view = renderView();
      await view.fail(0);
      await screen.findByRole("alert");
      const group = zone();

      retryButton().focus();
      await view.user.keyboard("{Enter}");

      expect(await screen.findByText(LOADING)).toBeInTheDocument();
      expect(group).toHaveFocus();
      await view.succeed(1, recovered);
      await expected();
      expect(zone()).toBe(group);
      expect(group).toHaveFocus();
    },
  );

  it("continues with the first control of the data on Tab", async () => {
    const view = renderView();
    await view.fail(0);
    await screen.findByRole("alert");
    retryButton().focus();
    await view.user.keyboard("{Enter}");
    await view.succeed(1, ["first"]);
    await screen.findByRole("list");

    await view.user.tab();

    expect(screen.getByLabelText("note")).toHaveFocus();
  });

  it("moves the focus to the zone when the retry of a reload succeeds", async () => {
    const view = renderView();
    await view.succeed(0, ["first"]);
    await screen.findByRole("list");
    view.reload();
    await view.fail(1);
    await screen.findByRole("alert");

    retryButton().focus();
    await view.user.keyboard("{Enter}");
    await view.succeed(2, ["first"]);

    await vi.waitFor(() =>
      expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
    );
    expect(zone()).toHaveFocus();
  });

  it("leaves a focus that is in a field when the error goes away", async () => {
    const view = renderView();
    await view.succeed(0, ["first"]);
    const note = await screen.findByLabelText("note");
    view.reload();
    await view.fail(1);
    await screen.findByRole("alert");
    note.focus();

    view.reload();
    await view.succeed(2, ["first"]);

    await vi.waitFor(() =>
      expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
    );
    expect(note).toHaveFocus();
  });
});
