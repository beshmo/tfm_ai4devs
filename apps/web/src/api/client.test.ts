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

  describe("local date on writes", () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    });

    function at(timeZone: string, instant: string): void {
      vi.stubEnv("TZ", timeZone);
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(instant) });
    }

    function recording() {
      const fetchMock = vi.fn<typeof fetch>(
        async () => new Response(null, { status: 204 }),
      );
      const client = createApiClient({
        queryClient: new QueryClient(),
        fetch: fetchMock,
      });
      const sentDates = () =>
        fetchMock.mock.calls.map(([, init]) =>
          new Headers(init?.headers).get("X-Client-Date"),
        );
      return { client, sentDates };
    }

    it.each([
      ["ahead of", "Pacific/Auckland", "2026-11-23T12:00:00Z", "2026-11-24"],
      ["behind", "America/Los_Angeles", "2026-11-23T03:00:00Z", "2026-11-22"],
    ])(
      "sends the local date in a zone %s UTC",
      async (_side, timeZone, instant, expected) => {
        at(timeZone, instant);
        const { client, sentDates } = recording();

        await client.request("/tasks", { method: "POST", body: {} });

        expect(sentDates()).toEqual([expected]);
      },
    );

    it.each(["POST", "PUT", "PATCH", "DELETE", "post"])(
      "sends it on %s, also without a body",
      async (method) => {
        at("Europe/Madrid", "2026-11-23T12:00:00Z");
        const { client, sentDates } = recording();

        await client.request("/tasks/1", { method });

        expect(sentDates()).toEqual(["2026-11-23"]);
      },
    );

    it.each([undefined, "GET", "get", "HEAD", "OPTIONS"])(
      "does not send it on a read (%s)",
      async (method) => {
        const { client, sentDates } = recording();

        await client.request("/tasks", { method });

        expect(sentDates()).toEqual([null]);
      },
    );

    it.each(["/auth/login", "/auth/logout"])(
      "does not send it to %s",
      async (path) => {
        const { client, sentDates } = recording();

        await client.request(path, { method: "POST" });

        expect(sentDates()).toEqual([null]);
      },
    );

    it("sends it to a path that only starts like auth", async () => {
      at("Europe/Madrid", "2026-11-23T12:00:00Z");
      const { client, sentDates } = recording();

      await client.request("/authors", { method: "POST" });

      expect(sentDates()).toEqual(["2026-11-23"]);
    });

    it("reads the date on each request, also past midnight", async () => {
      // Local midnight of 31 December in Auckland is 11:00 UTC.
      at("Pacific/Auckland", "2026-12-31T10:59:00Z");
      const { client, sentDates } = recording();
      await client.request("/tasks", { method: "POST" });

      vi.setSystemTime(new Date("2026-12-31T11:01:00Z"));
      await client.request("/tasks", { method: "POST" });

      expect(sentDates()).toEqual(["2026-12-31", "2027-01-01"]);
    });
  });
});
