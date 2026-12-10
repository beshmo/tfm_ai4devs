import {
  All,
  Controller,
  Delete,
  Get,
  INestApplication,
  Options,
  Patch,
  Post,
  Put,
  Search,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  listRegisteredRoutes,
  listUnknownMiddleware,
  materializePath,
} from "./registered-routes";

@Controller("things")
class ThingsController {
  @Get() list() {}
  @Post() create() {}
  @Put(":id") replace() {}
  @Patch(":id") update() {}
  @Delete(":id") remove() {}
  @All("any") any() {}
  @Options("opt") opt() {}
  @Search("search") search() {}
}

describe("listRegisteredRoutes", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ThingsController],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    // A middleware layer has no `route` and must not be listed.
    app.use((_req: unknown, _res: unknown, next: () => void) => next());
    await app.init();
  });
  afterAll(() => app.close());

  it("lists method and path with the /api prefix, keeping parameters", () => {
    const routes = listRegisteredRoutes(app);

    expect(routes).toEqual(
      expect.arrayContaining([
        { method: "GET", path: "/api/things" },
        { method: "POST", path: "/api/things" },
        { method: "PUT", path: "/api/things/:id" },
        { method: "PATCH", path: "/api/things/:id" },
        { method: "DELETE", path: "/api/things/:id" },
      ]),
    );
  });

  it("lists every HTTP method of a route, not only the five usual ones", () => {
    const routes = listRegisteredRoutes(app);

    expect(routes).toEqual(
      expect.arrayContaining([
        { method: "OPTIONS", path: "/api/things/opt" },
        { method: "SEARCH", path: "/api/things/search" },
      ]),
    );
  });

  it("lists an @All() route once per verb (Express 5 registers it with every verb)", () => {
    const methods = listRegisteredRoutes(app)
      .filter((r) => r.path === "/api/things/any")
      .map((r) => r.method);

    expect(methods).toEqual(
      expect.arrayContaining([
        "DELETE",
        "GET",
        "HEAD",
        "OPTIONS",
        "PATCH",
        "POST",
        "PUT",
      ]),
    );
    expect(new Set(methods).size).toBe(methods.length);
  });

  it("expands a router-level `_all` route to GET and POST", () => {
    const fake = {
      getHttpAdapter: () => ({
        getInstance: () => ({
          router: {
            stack: [{ route: { path: "/api/any", methods: { _all: true } } }],
          },
        }),
      }),
    } as unknown as INestApplication;

    expect(listRegisteredRoutes(fake)).toEqual([
      { method: "GET", path: "/api/any" },
      { method: "POST", path: "/api/any" },
    ]);
  });

  it("returns only routes, never middleware layers", () => {
    const routes = listRegisteredRoutes(app);

    expect(routes.every((r) => r.path.startsWith("/api/things"))).toBe(true);
  });
});

describe("materializePath", () => {
  it("replaces named parameters and wildcards with a fixed filler", () => {
    expect(materializePath("/api/things/:id")).toBe("/api/things/x");
    expect(materializePath("/api/a/:one/b/:two")).toBe("/api/a/x/b/x");
    expect(materializePath("/api/files/*path")).toBe("/api/files/x");
  });

  it("leaves a path without parameters untouched", () => {
    expect(materializePath("/api/health")).toBe("/api/health");
  });
});

describe("listUnknownMiddleware", () => {
  const build = async (mount?: (app: INestApplication) => void) => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ThingsController],
    }).compile();
    const nest = moduleRef.createNestApplication();
    nest.setGlobalPrefix("api");
    mount?.(nest);
    await nest.init();
    return nest;
  };

  it("reports nothing for an app that only has Nest's own layers", async () => {
    const nest = await build();
    try {
      expect(listUnknownMiddleware(nest)).toEqual([]);
    } finally {
      await nest.close();
    }
  });

  it("reports a handler mounted with app.use() that answers outside the guard", async () => {
    const nest = await build((a) =>
      a.use(
        "/api/raw",
        function rawHandler(_q: unknown, res: { json(b: unknown): void }) {
          res.json({ secret: "raw" });
        },
      ),
    );
    try {
      expect(listUnknownMiddleware(nest).map((l) => l.name)).toEqual([
        "rawHandler",
      ]);
    } finally {
      await nest.close();
    }
  });

  it("reports an anonymous arrow function too", async () => {
    const nest = await build((a) =>
      a.use("/api/raw", (_q: unknown, res: { json(b: unknown): void }) =>
        res.json({}),
      ),
    );
    try {
      expect(listUnknownMiddleware(nest)).toHaveLength(1);
    } finally {
      await nest.close();
    }
  });
});
