import { QueryClient } from "@tanstack/react-query";
import { ApiError, NetworkError, createApiClient } from "./client";

function jsonResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
  });
}

function setup(response: Response | Error) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(["tasks"], [{ id: "T-001" }]);
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  const client = createApiClient({ queryClient, fetch: fetchMock });
  const listener = vi.fn();
  client.onSessionLost(listener);
  return { queryClient, fetchMock, client, listener };
}

describe("api client", () => {
  it("sends relative same-origin requests under /api with cookies", async () => {
    const { client, fetchMock } = setup(jsonResponse(200, { status: "ok" }));

    await expect(client.request("/health")).resolves.toEqual({ status: "ok" });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/health");
    expect(init.credentials).toBe("same-origin");
  });

  it("sends JSON bodies with the JSON content type", async () => {
    const { client, fetchMock } = setup(jsonResponse(201, { id: "1" }));

    await client.request("/entries", { method: "POST", body: { a: 1 } });

    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"a":1}');
    expect(new Headers(init.headers).get("Content-Type")).toBe(
      "application/json",
    );
  });

  it("returns undefined for a 204 response", async () => {
    const { client } = setup(jsonResponse(204));
    await expect(
      client.request("/auth/logout", { method: "POST" }),
    ).resolves.toBeUndefined();
  });

  describe("401 handling", () => {
    it("clears the cache and notifies once", async () => {
      const { client, queryClient, listener } = setup(
        jsonResponse(401, {
          code: "UNAUTHENTICATED",
          message: "Sesión no válida",
        }),
      );

      await expect(client.request("/tasks")).rejects.toMatchObject({
        status: 401,
      });

      expect(queryClient.getQueryData(["tasks"])).toBeUndefined();
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("clears the cache and notifies when the 401 body is empty", async () => {
      const { client, queryClient, listener } = setup(jsonResponse(401));

      await expect(client.request("/tasks")).rejects.toBeInstanceOf(ApiError);

      expect(queryClient.getQueryData(["tasks"])).toBeUndefined();
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("stops notifying after unsubscribing", async () => {
      const { client, listener } = setup(jsonResponse(401));
      const other = vi.fn();
      const unsubscribe = client.onSessionLost(other);
      unsubscribe();

      await client.request("/tasks").catch(() => undefined);

      expect(listener).toHaveBeenCalledTimes(1);
      expect(other).not.toHaveBeenCalled();
    });

    it("does not treat a failed login as a lost session", async () => {
      const { client, queryClient, listener } = setup(
        jsonResponse(401, {
          code: "INVALID_CREDENTIALS",
          message: "Credenciales incorrectas",
        }),
      );

      await expect(
        client.request("/auth/login", {
          method: "POST",
          body: { username: "u", password: "p" },
        }),
      ).rejects.toMatchObject({ status: 401, code: "INVALID_CREDENTIALS" });

      expect(listener).not.toHaveBeenCalled();
      expect(queryClient.getQueryData(["tasks"])).toEqual([{ id: "T-001" }]);
    });
  });

  describe("Retry-After", () => {
    function rateLimited(retryAfter?: string): Response {
      return new Response(
        JSON.stringify({ code: "RATE_LIMITED", message: "Too many attempts" }),
        {
          status: 429,
          headers:
            retryAfter === undefined ? {} : { "Retry-After": retryAfter },
        },
      );
    }

    async function loginError(response: Response) {
      const { client, listener } = setup(response);
      const error = await client
        .request("/auth/login", {
          method: "POST",
          body: { username: "u", password: "p" },
        })
        .catch((e: unknown) => e);
      return { error: error as ApiError, listener };
    }

    it("exposes the waiting time in seconds without reporting a lost session", async () => {
      const { error, listener } = await loginError(rateLimited("900"));

      expect(error).toMatchObject({
        status: 429,
        code: "RATE_LIMITED",
        retryAfterSeconds: 900,
      });
      expect(listener).not.toHaveBeenCalled();
    });

    it("accepts a zero waiting time", async () => {
      const { error } = await loginError(rateLimited("0"));

      expect(error.retryAfterSeconds).toBe(0);
    });

    it.each([
      ["missing", undefined],
      ["empty", ""],
      ["text", "soon"],
      ["negative", "-5"],
      ["decimal", "1.5"],
      ["an HTTP date", "Wed, 21 Oct 2026 07:28:00 GMT"],
    ])("leaves the waiting time absent when it is %s", async (_case, value) => {
      const { error } = await loginError(rateLimited(value));

      expect(error).toBeInstanceOf(ApiError);
      expect(error.retryAfterSeconds).toBeUndefined();
      expect(error).toMatchObject({
        status: 429,
        code: "RATE_LIMITED",
        message: "Too many attempts",
      });
    });
  });

  describe("other errors", () => {
    it("exposes the API error schema without touching the cache", async () => {
      const { client, queryClient, listener } = setup(
        jsonResponse(400, {
          code: "VALIDATION_ERROR",
          message: "Datos no válidos",
          details: { field: "date" },
        }),
      );

      const error = await client.request("/entries").catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({
        status: 400,
        code: "VALIDATION_ERROR",
        message: "Datos no válidos",
        details: { field: "date" },
      });
      expect(queryClient.getQueryData(["tasks"])).toEqual([{ id: "T-001" }]);
      expect(listener).not.toHaveBeenCalled();
    });

    it("tolerates non-JSON error bodies", async () => {
      const { client } = setup(
        new Response("<html>Bad gateway</html>", { status: 502 }),
      );

      await expect(client.request("/tasks")).rejects.toMatchObject({
        status: 502,
        code: "UNKNOWN_ERROR",
      });
    });

    it("reports network failures as NetworkError", async () => {
      const { client, queryClient, listener } = setup(
        new TypeError("Failed to fetch"),
      );

      const error = await client.request("/tasks").catch((e: unknown) => e);

      expect(error).toBeInstanceOf(NetworkError);
      expect(error).not.toBeInstanceOf(ApiError);
      expect(queryClient.getQueryData(["tasks"])).toEqual([{ id: "T-001" }]);
      expect(listener).not.toHaveBeenCalled();
    });
  });
});
