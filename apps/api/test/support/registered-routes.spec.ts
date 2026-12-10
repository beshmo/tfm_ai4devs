import {
  All,
  Controller,
  Delete,
  Get,
  INestApplication,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { listRegisteredRoutes, materializePath } from "./registered-routes";

@Controller("things")
class ThingsController {
  @Get() list() {}
  @Post() create() {}
  @Put(":id") replace() {}
  @Patch(":id") update() {}
  @Delete(":id") remove() {}
  @All("any") any() {}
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

  it("lists an @All() route once per method (Express registers each one)", () => {
    const routes = listRegisteredRoutes(app).filter(
      (r) => r.path === "/api/things/any",
    );

    expect(routes.map((r) => r.method).sort()).toEqual([
      "DELETE",
      "GET",
      "PATCH",
      "POST",
      "PUT",
    ]);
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

    expect(routes).toHaveLength(10);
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
