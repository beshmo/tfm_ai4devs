import {
  QueryClientProvider,
  onlineManager,
  useMutation,
  useQuery,
} from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { createApiClient } from "../api";
import { QueryView } from "../shared/states";
import { server } from "../test/server";
import { createQueryClient } from "./query-client";

const LOAD_FAILED = "No se han podido cargar los datos.";

function renderProbe() {
  const queryClient = createQueryClient();
  const apiClient = createApiClient({ queryClient });
  const onError = vi.fn();

  function Probe() {
    const query = useQuery({
      queryKey: ["items"],
      queryFn: ({ signal }) =>
        apiClient.request<string[]>("/items", { signal }),
    });
    const save = useMutation({
      mutationFn: () => apiClient.request("/items", { method: "POST" }),
      onError,
    });
    return (
      <>
        <QueryView
          query={query}
          isEmpty={(items) => items.length === 0}
          emptyText="fake nothing yet"
          label="fake item list"
        >
          {() => <p>fake items</p>}
        </QueryView>
        <button type="button" onClick={() => save.mutate()}>
          save
        </button>
      </>
    );
  }

  render(
    <QueryClientProvider client={queryClient}>
      <Probe />
    </QueryClientProvider>,
  );
  return { onError, user: userEvent.setup() };
}

describe("createQueryClient", () => {
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it("shows the error of a failed query after a single request", async () => {
    let requests = 0;
    server.use(
      http.get("/api/items", () => {
        requests += 1;
        return new HttpResponse(null, { status: 500 });
      }),
    );

    renderProbe();

    expect(await screen.findByRole("alert")).toHaveTextContent(LOAD_FAILED);
    expect(requests).toBe(1);
  });

  it("loads again when the network comes back", async () => {
    let reachable = false;
    server.use(
      http.get("/api/items", () =>
        reachable ? HttpResponse.json(["first"]) : HttpResponse.error(),
      ),
    );
    onlineManager.setOnline(false);
    renderProbe();
    await screen.findByRole("alert");

    reachable = true;
    act(() => onlineManager.setOnline(true));

    expect(await screen.findByText("fake items")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("fails at once, without pausing, when the browser is offline", async () => {
    server.use(
      http.get("/api/items", () => HttpResponse.error()),
      http.post("/api/items", () => HttpResponse.error()),
    );
    onlineManager.setOnline(false);

    const { user, onError } = renderProbe();

    expect(await screen.findByRole("alert")).toHaveTextContent(LOAD_FAILED);
    await user.click(screen.getByRole("button", { name: "save" }));
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
  });
});
