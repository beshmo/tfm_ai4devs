import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { HttpResponse, http } from "msw";
import { server } from "../test/server";
import { createApiClient } from "./client";
import {
  createObjective,
  objectivesQuery,
  reloadObjectives,
  updateObjective,
} from "./objectives";

const ID = "3f6b1c0a-0000-4000-8000-000000000001";

const objective = (title: string) => ({
  id: ID,
  title,
  description: null,
  measurement: null,
  archived: false,
  counts: { tasks: 0, completed: 0, achievements: 0 },
});

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return { queryClient, client: createApiClient({ queryClient }) };
}

function listAnswers(body: unknown) {
  server.use(
    http.get("/api/objectives", () => HttpResponse.json(body as object)),
  );
}

describe("objectivesQuery", () => {
  it("asks for the list with the signal of the query and returns its items", async () => {
    const { queryClient, client } = setup();
    listAnswers({ items: [objective("First")] });
    const request = vi.spyOn(client, "request");

    const items = await queryClient.fetchQuery(objectivesQuery(client));

    expect(items).toEqual([objective("First")]);
    expect(request).toHaveBeenCalledWith("/objectives", {
      signal: expect.any(AbortSignal),
    });
  });

  it("rejects a 200 that does not match the contract", async () => {
    const { queryClient, client } = setup();
    listAnswers({ items: [{ id: ID }] });

    await expect(
      queryClient.fetchQuery(objectivesQuery(client)),
    ).rejects.toThrow();
  });
});

describe("saving an objective", () => {
  it.each([
    [
      "createObjective",
      "POST",
      "/api/objectives",
      (client: ReturnType<typeof setup>["client"]) =>
        createObjective(client, { title: "First", description: null }),
      { title: "First", description: null },
    ],
    [
      "updateObjective",
      "PATCH",
      `/api/objectives/${ID}`,
      (client: ReturnType<typeof setup>["client"]) =>
        updateObjective(client, ID, { measurement: "Weekly" }),
      { measurement: "Weekly" },
    ],
  ])(
    "%s sends its body and accepts an answer outside the contract",
    async (_name, method, path, save, expected) => {
      const sent: unknown[] = [];
      const record = async ({ request }: { request: Request }) => {
        const { pathname } = new URL(request.url);
        sent.push([request.method, pathname, await request.json()]);
        return HttpResponse.json({ unexpected: true });
      };
      server.use(
        http.all("/api/objectives", record),
        http.all("/api/objectives/:id", record),
      );
      const { client } = setup();

      await expect(save(client)).resolves.toBeUndefined();

      expect(sent).toEqual([[method, path, expected]]);
    },
  );
});

describe("reloadObjectives", () => {
  it("sends a new request during the first load and drops its late answer", async () => {
    const answers: ((response: Response) => void)[] = [];
    server.use(
      http.get(
        "/api/objectives",
        () => new Promise<Response>((resolve) => answers.push(resolve)),
      ),
    );
    const { queryClient, client } = setup();
    const query = objectivesQuery(client);
    const unsubscribe = new QueryObserver(queryClient, query).subscribe(
      () => undefined,
    );
    await vi.waitFor(() => expect(answers).toHaveLength(1));

    const reloaded = reloadObjectives(queryClient);

    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]!(HttpResponse.json({ items: [objective("New")] }));
    await reloaded;
    answers[0]!(HttpResponse.json({ items: [objective("Old")] }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(queryClient.getQueryData(query.queryKey)).toEqual([
      objective("New"),
    ]);
    unsubscribe();
  });
});
