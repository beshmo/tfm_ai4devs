import { QueryClient } from "@tanstack/react-query";
import { HttpResponse, http } from "msw";
import { server } from "../test/server";
import { fetchCurrentUser, login, logout } from "./auth";
import { ApiError, NetworkError, createApiClient } from "./client";

function client() {
  return createApiClient({ queryClient: new QueryClient() });
}

describe("auth api", () => {
  it("logs in sending only the username and password and returns the user", async () => {
    let body: unknown;
    server.use(
      http.post("/api/auth/login", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ username: "demo" });
      }),
    );

    await expect(
      login(client(), { username: "demo", password: "invented-secret" }),
    ).resolves.toEqual({ username: "demo" });
    expect(body).toEqual({ username: "demo", password: "invented-secret" });
  });

  it("rejects with the API error when the login is refused", async () => {
    server.use(
      http.post("/api/auth/login", () =>
        HttpResponse.json(
          { code: "INVALID_CREDENTIALS", message: "Invalid credentials" },
          { status: 401 },
        ),
      ),
    );

    await expect(
      login(client(), { username: "demo", password: "invented-wrong" }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("accepts a 204 logout", async () => {
    let calls = 0;
    server.use(
      http.post("/api/auth/logout", () => {
        calls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await expect(logout(client())).resolves.toBeUndefined();
    expect(calls).toBe(1);
  });

  it("returns the current user", async () => {
    server.use(
      http.get("/api/auth/me", () => HttpResponse.json({ username: "demo" })),
    );

    await expect(fetchCurrentUser(client())).resolves.toEqual({
      username: "demo",
    });
  });

  it("forwards the abort signal when reading the current user", async () => {
    server.use(
      http.get("/api/auth/me", () => HttpResponse.json({ username: "demo" })),
    );
    const controller = new AbortController();
    controller.abort();

    await expect(
      fetchCurrentUser(client(), { signal: controller.signal }),
    ).rejects.toBeInstanceOf(NetworkError);
  });

  it.each([
    ["an unknown shape", () => HttpResponse.json({ name: "demo" })],
    [
      "extra fields",
      () => HttpResponse.json({ username: "demo", role: "admin" }),
    ],
    ["an HTML page", () => HttpResponse.html("<html>proxy</html>")],
  ])(
    "rejects a 200 response with %s in both user reads",
    async (_case, response) => {
      server.use(
        http.get("/api/auth/me", response),
        http.post("/api/auth/login", response),
      );

      await expect(fetchCurrentUser(client())).rejects.toBeInstanceOf(Error);
      await expect(
        login(client(), { username: "demo", password: "invented-secret" }),
      ).rejects.toBeInstanceOf(Error);
    },
  );
});
