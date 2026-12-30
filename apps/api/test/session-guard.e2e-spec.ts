import { createHmac, randomBytes } from "node:crypto";
import {
  All,
  Controller,
  Get,
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
  Options,
  Search,
} from "@nestjs/common";
import * as argon2 from "argon2";
import request from "supertest";
import type { User } from "../src/domain/user/user";
import type { UserRepository } from "../src/domain/user/user-repository";
import {
  SESSION_CONFIG,
  USER_REPOSITORY,
} from "../src/interface/auth/auth.tokens";
import { Public } from "../src/interface/session/public.decorator";
import { createTestApp } from "./helpers";
import {
  findRoutesAnsweringWithoutSession,
  listRegisteredRoutes,
  listUnknownMiddleware,
} from "./support/registered-routes";

/** Test-only: a route someone marked `@Public()` by mistake. */
@Controller("leaky-probe")
class LeakyProbeController {
  @Public()
  @Get()
  leak() {
    return { secret: "data" };
  }
}

/** Test-only: a new route that declares nothing about protection. */
@Controller("protected-probe")
class ProtectedProbeController {
  @Get()
  read() {
    return { secret: "data" };
  }
}

/** Test-only: `@Public()` routes on verbs outside GET/POST/PUT/PATCH/DELETE. */
@Controller("verb-probe")
class VerbProbeController {
  @Public()
  @Options("opt")
  opt() {
    return { secret: "data" };
  }

  @Public()
  @Search("search")
  search() {
    return { secret: "data" };
  }

  @Public()
  @All("any")
  any() {
    return { secret: "data" };
  }
}

/** Test-only: middleware registered by a module, answering without a session. */
@Module({})
class ModuleMiddlewareProbe implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((_req: unknown, res: { json(b: unknown): void }) =>
        res.json({ secret: "data" }),
      )
      .forRoutes("mw-leak"); // the global prefix adds /api
  }
}

// Passwords are generated per run: no password literal lives in the repository.
const PASSWORD = randomBytes(18).toString("base64url");
const SECRET = randomBytes(32).toString("base64url");

class InMemoryUsers implements UserRepository {
  constructor(private readonly users: User[]) {}
  async findByUsername(username: string): Promise<User | null> {
    return this.users.find((u) => u.username === username) ?? null;
  }
  async findById(id: string): Promise<User | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }
}

/** Signs a session id the way `cookie-signature` does for `express-session`. */
const signedCookie = (sessionId: string, secret = SECRET): string =>
  `sid=${encodeURIComponent(
    `s:${sessionId}.${createHmac("sha256", secret)
      .update(sessionId)
      .digest("base64")
      .replaceAll("=", "")}`,
  )}`;

describe("session guard", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const hash = await argon2.hash(PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 1024,
      timeCost: 1,
      parallelism: 1,
    });
    const users = new InMemoryUsers([
      { id: "id-demo", username: "demo", passwordHash: hash },
    ]);
    app = await createTestApp(
      new Map<unknown, unknown>([
        [USER_REPOSITORY, users],
        [SESSION_CONFIG, { secret: SECRET, secure: false }],
      ]),
    );
  });
  afterAll(() => app.close());

  const server = () => app.getHttpServer();
  const setCookies = (res: request.Response): string[] =>
    (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
  const login = () =>
    request(server())
      .post("/api/auth/login")
      .send({ username: "demo", password: PASSWORD });
  const cookieOf = (res: request.Response): string =>
    (setCookies(res).find((c) => c.startsWith("sid=")) ?? "").split(";")[0];

  const expectUnauthenticated = (res: request.Response) => {
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      code: "UNAUTHENTICATED",
      message: expect.any(String),
    });
    expect(setCookies(res).filter((c) => c.startsWith("sid="))).toEqual([]);
  };

  it.each([
    ["GET", "/api/auth/me"],
    ["POST", "/api/auth/logout"],
  ] as const)(
    "answers 401 UNAUTHENTICATED for %s %s without a cookie",
    async (method, path) => {
      const res =
        await request(server())[method === "GET" ? "get" : "post"](path);

      expectUnauthenticated(res);
    },
  );

  it("answers 401 for a cookie signed for a session that does not exist", async () => {
    const res = await request(server())
      .get("/api/auth/me")
      .set("Cookie", signedCookie("a-session-id-that-was-never-stored"));

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  it("answers 401 for a cookie whose signature was tampered with", async () => {
    const cookie = cookieOf(await login());
    const last = cookie.slice(-1);
    const tampered = cookie.slice(0, -1) + (last === "A" ? "B" : "A");

    const res = await request(server())
      .get("/api/auth/me")
      .set("Cookie", tampered);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  it("answers 401 on me with the cookie of a session that was closed", async () => {
    const cookie = cookieOf(await login());
    const out = await request(server())
      .post("/api/auth/logout")
      .set("Cookie", cookie);
    expect(out.status).toBe(204);

    const res = await request(server())
      .get("/api/auth/me")
      .set("Cookie", cookie);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("UNAUTHENTICATED");
  });

  it("checks the session before the body: logout with an unknown property is 401, not 400", async () => {
    const res = await request(server())
      .post("/api/auth/logout")
      .set("Content-Type", "application/json")
      .send({ unexpected: true });

    expectUnauthenticated(res);
  });

  it("serves login and health without a cookie", async () => {
    expect((await login()).status).toBe(200);
    const health = await request(server()).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: "ok" });
  });

  it("answers 404 NOT_FOUND without data for an unregistered path and no cookie", async () => {
    const res = await request(server()).get("/api/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      code: "NOT_FOUND",
      message: expect.any(String),
    });
  });

  describe("route coverage", () => {
    it("lists the known routes taken from the router", () => {
      const routes = listRegisteredRoutes(app);

      expect(routes).toEqual(
        expect.arrayContaining([
          { method: "POST", path: "/api/auth/logout" },
          { method: "GET", path: "/api/auth/me" },
          { method: "POST", path: "/api/auth/login" },
          { method: "GET", path: "/api/health" },
          { method: "POST", path: "/api/objectives" },
          { method: "PATCH", path: "/api/objectives/:id" },
        ]),
      );
    });

    it("answers without a session only on login and health", async () => {
      const open = await findRoutesAnsweringWithoutSession(app);

      expect(open).toEqual(
        expect.arrayContaining([
          { method: "POST", path: "/api/auth/login" },
          { method: "GET", path: "/api/health" },
        ]),
      );
      expect(open).toHaveLength(2);
    });

    it("has no middleware outside the known list answering before the guard", () => {
      expect(listUnknownMiddleware(app)).toEqual([]);
    });

    it("reports a handler mounted with app.use() that bypasses the guard", async () => {
      const probed = await createTestApp(new Map(), [], (a) =>
        a.use("/api/raw", (_q: unknown, res: { json(b: unknown): void }) =>
          res.json({ secret: "raw" }),
        ),
      );
      try {
        const raw = await request(probed.getHttpServer()).get("/api/raw");
        expect(raw.status).toBe(200);
        expect(listUnknownMiddleware(probed)).toHaveLength(1);
      } finally {
        await probed.close();
      }
    });

    it("reports middleware registered by a module through NestModule.configure()", async () => {
      const probed = await createTestApp(new Map(), [], undefined, [
        ModuleMiddlewareProbe,
      ]);
      try {
        const leak = await request(probed.getHttpServer()).get("/api/mw-leak");
        expect(leak.status).toBe(200);
        expect(leak.body).toEqual({ secret: "data" });

        const unknown = listUnknownMiddleware(probed);
        const open = await findRoutesAnsweringWithoutSession(probed);

        expect(unknown.length + open.length).toBeGreaterThan(0);
        expect(unknown.map((l) => l.name)).toContain("handler");
      } finally {
        await probed.close();
      }
    });

    it("reports @Public() routes on OPTIONS, SEARCH and @All()", async () => {
      const probed = await createTestApp(new Map(), [VerbProbeController]);
      try {
        const open = await findRoutesAnsweringWithoutSession(probed);

        expect(open).toEqual(
          expect.arrayContaining([
            { method: "OPTIONS", path: "/api/verb-probe/opt" },
            { method: "SEARCH", path: "/api/verb-probe/search" },
            { method: "GET", path: "/api/verb-probe/any" },
            { method: "HEAD", path: "/api/verb-probe/any" },
            { method: "OPTIONS", path: "/api/verb-probe/any" },
          ]),
        );
      } finally {
        await probed.close();
      }
    });

    it("does not disturb the login attempt limiter", async () => {
      await findRoutesAnsweringWithoutSession(app);

      expect((await login()).status).toBe(200);
    });

    it("reports a route marked @Public() by mistake and covers a new unmarked one", async () => {
      const probed = await createTestApp(
        new Map<unknown, unknown>([
          [SESSION_CONFIG, { secret: SECRET, secure: false }],
        ]),
        [LeakyProbeController, ProtectedProbeController],
      );
      try {
        const listed = listRegisteredRoutes(probed);
        expect(listed).toEqual(
          expect.arrayContaining([
            { method: "GET", path: "/api/leaky-probe" },
            { method: "GET", path: "/api/protected-probe" },
          ]),
        );

        const open = await findRoutesAnsweringWithoutSession(probed);

        expect(open).toContainEqual({
          method: "GET",
          path: "/api/leaky-probe",
        });
        expect(open).not.toContainEqual({
          method: "GET",
          path: "/api/protected-probe",
        });
      } finally {
        await probed.close();
      }
    });

    it("answers 401 on a new route that declares nothing", async () => {
      const probed = await createTestApp(new Map(), [ProtectedProbeController]);
      try {
        const res = await request(probed.getHttpServer()).get(
          "/api/protected-probe",
        );

        expectUnauthenticated(res);
      } finally {
        await probed.close();
      }
    });
  });
});
