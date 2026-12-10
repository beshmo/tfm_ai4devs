import { INestApplication } from "@nestjs/common";
import request from "supertest";

export interface RouteKey {
  /** Upper-case HTTP verb exactly as Express registered it (e.g. `OPTIONS`). */
  method: string;
  path: string;
}

interface RouterLayer {
  name?: string;
  handle?: { toString(): string };
  route?: { path: string; methods: Record<string, boolean | undefined> };
}

const FILLER = "x";

/**
 * Lists the routes registered in the running app, read from the Express router
 * (not from a hand-written list), so routes added by later stories are covered
 * automatically. Every verb flagged on the route is listed (OPTIONS, SEARCH...).
 * Nest registers `@All()` one verb at a time, so it shows up as separate verbs;
 * a router-level `_all` route (only made by calling `router.all()` directly) is
 * expanded to GET and POST as a minimum.
 */
export function listRegisteredRoutes(app: INestApplication): RouteKey[] {
  const instance = app.getHttpAdapter().getInstance() as {
    router: { stack: RouterLayer[] };
  };
  const routes: RouteKey[] = [];
  for (const layer of instance.router.stack) {
    if (!layer.route) continue;
    const { path, methods } = layer.route;
    const wanted = methods._all
      ? ["GET", "POST"]
      : Object.keys(methods)
          .filter((m) => methods[m])
          .map((m) => m.toUpperCase());
    for (const method of wanted) routes.push({ method, path });
  }
  return routes;
}

/** Replaces `:name` and `*name` segments by a fixed filler value. */
export function materializePath(path: string): string {
  return path.replace(/[:*][A-Za-z0-9_]+/g, FILLER);
}

/**
 * Calls every registered route with no cookie (JSON content type and `{}` on
 * writes so the JSON middleware does not answer before the guard) and returns
 * the routes that did not answer `401 UNAUTHENTICATED` or that set a session.
 */
export async function findRoutesAnsweringWithoutSession(
  app: INestApplication,
): Promise<RouteKey[]> {
  const open: RouteKey[] = [];
  for (const route of listRegisteredRoutes(app)) {
    // Node's HTTP server hands CONNECT to a separate `connect` event and never
    // to Express, so no route can answer it and the request would just hang.
    if (route.method === "CONNECT") continue;
    const url = materializePath(route.path);
    const agent = request(app.getHttpServer()) as unknown as Record<
      string,
      (u: string) => request.Test
    >;
    const bare = route.method === "GET" || route.method === "HEAD";
    const base = agent[route.method.toLowerCase()](url);
    const res = await (bare
      ? base
      : base.set("Content-Type", "application/json").send({}));
    const cookies =
      (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
    const setsSession = cookies.some((c) => c.startsWith("sid="));
    // HEAD has no body: only the status can be compared.
    const unauthenticated =
      res.status === 401 &&
      (route.method === "HEAD" || res.body?.code === "UNAUTHENTICATED");
    if (!unauthenticated || setsSession) open.push(route);
  }
  return open;
}

export interface UnknownLayer {
  /** Express layer name (`<anonymous>` for arrow functions). */
  name: string;
  /** Position in the router stack. */
  index: number;
}

/**
 * Middleware layers Nest and this app install on purpose. A layer is known by
 * its name and, for anonymous functions, by a marker in its source. Any other
 * layer, such as a handler added with `app.use("/api/raw", ...)`, can answer
 * before `SessionGuard` runs and is therefore reported.
 *
 * Adding a legitimate middleware to the app makes the contract test fail until
 * it is added here, deliberately: do it only after checking that it answers
 * nothing without a session.
 */
const KNOWN_MIDDLEWARE: { name: string; sourceIncludes?: string }[] = [
  { name: "requireJsonContentType" },
  { name: "jsonParser" },
  { name: "urlencodedParser" },
  { name: "session" },
  // Nest's response hook, its 404 handler and its error handler (all anonymous).
  { name: "<anonymous>", sourceIncludes: "onResponseHook" },
  { name: "<anonymous>", sourceIncludes: "targetCallback" },
];

/** Returns the router layers without a `route` that are not in `KNOWN_MIDDLEWARE`. */
export function listUnknownMiddleware(app: INestApplication): UnknownLayer[] {
  const instance = app.getHttpAdapter().getInstance() as {
    router: { stack: RouterLayer[] };
  };
  const unknown: UnknownLayer[] = [];
  instance.router.stack.forEach((layer, index) => {
    if (layer.route) return;
    const name = layer.name || "<anonymous>";
    const source = layer.handle?.toString() ?? "";
    const known = KNOWN_MIDDLEWARE.some(
      (k) =>
        k.name === name &&
        (k.sourceIncludes === undefined || source.includes(k.sourceIncludes)),
    );
    if (!known) unknown.push({ name, index });
  });
  return unknown;
}
