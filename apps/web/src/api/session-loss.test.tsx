import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createApiClient } from "./client";

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  let status = 200;
  const client = createApiClient({
    queryClient,
    fetch: async () =>
      status === 200
        ? new Response(JSON.stringify({ title: "Mis tareas" }), {
            status,
            headers: { "Content-Type": "application/json" },
          })
        : new Response(null, { status }),
  });
  const onLost = vi.fn();
  client.onSessionLost(onLost);

  function Tasks() {
    const { data } = useQuery({
      queryKey: ["tasks"],
      queryFn: () => client.request<{ title: string }>("/tasks"),
      staleTime: Infinity,
    });
    return (
      <>
        <p>{data?.title ?? "sin datos"}</p>
        <button
          onClick={() => void client.request("/summary").catch(() => undefined)}
        >
          Actualizar
        </button>
      </>
    );
  }

  render(
    <QueryClientProvider client={queryClient}>
      <Tasks />
    </QueryClientProvider>,
  );
  return { queryClient, onLost, expire: () => (status = 401) };
}

describe("session loss with TanStack Query", () => {
  it("drops cached data from the screen when any request returns 401", async () => {
    const { queryClient, onLost, expire } = setup();
    expect(await screen.findByText("Mis tareas")).toBeInTheDocument();

    expire();
    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    });

    await waitFor(() => expect(onLost).toHaveBeenCalledTimes(1));
    expect(queryClient.getQueryData(["tasks"])).toBeUndefined();
  });
});
