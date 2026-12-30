import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { replaceJsonBodyError } from "../../src/interface/errors/json-body-error.middleware";
import { requireJsonContentType } from "../../src/interface/json-content-type.middleware";

export interface RouteKey {
  /** Upper-case HTTP verb exactly as Express registered it (e.g. `OPTIONS`). */
  method: string;
  path: string;
}

interface RouterLayer {
  name?: string;
  handle?: { toString(): string; length: number };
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
  return path.replace(/[:*]\w+/g, FILLER);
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

interface KnownLayer {
  name: string;
  /** Checks where the layer comes from, not only what it is called. */
  isOrigin: (layer: RouterLayer, source: string) => boolean;
  /** Anonymous layers can appear at most once; named ones may repeat. */
  once?: boolean;
}

/**
 * Middleware layers Nest and this app install on purpose. A layer is known by its
 * name AND by its origin, so a function of our own called `session` is reported:
 * - `requireJsonContentType`: same function object as the one the app mounts.
 * - `replaceJsonBodyError`: same function object; it only calls `next`.
 * - `jsonParser`, `urlencodedParser`: body-parser's shared `read(...)` call.
 * - `session`: express-session's own source (`req.sessionStore = store`).
 * - The three anonymous layers Nest adds (response hook, 404 handler, error
 *   handler) are told apart by the source of `router-proxy.js` / the adapter and
 *   by arity (3 vs 4 arguments), and each may appear only once.
 *
 * Middleware registered by a module (`NestModule.configure()`) is not anonymous:
 * Nest 11 mounts it as a layer named `handler` (it wraps the proxy with a
 * `handledRequests` guard), so it is reported by name. The "at most once" rule
 * covers the case where a later Nest drops that wrapper and the proxy of a module
 * middleware shares the 404 handler's code: the second copy is then unknown.
 *
 * Adding a legitimate middleware to the app makes the contract test fail until
 * it is added here, deliberately: do it only after checking that it answers
 * nothing without a session.
 */
const KNOWN_MIDDLEWARE: KnownLayer[] = [
  {
    name: "requireJsonContentType",
    isOrigin: (layer) => layer.handle === requireJsonContentType,
  },
  {
    name: "jsonParser",
    isOrigin: (_l, source) => source.includes("read(req, res, next, parse"),
  },
  {
    name: "replaceJsonBodyError",
    isOrigin: (layer) => layer.handle === replaceJsonBodyError,
  },
  {
    name: "urlencodedParser",
    isOrigin: (_l, source) => source.includes("read(req, res, next, parse"),
  },
  {
    name: "session",
    isOrigin: (_l, source) => source.includes("req.sessionStore = store"),
  },
  {
    // Nest's response hook, installed by the Express adapter.
    name: "<anonymous>",
    isOrigin: (_l, source) => source.includes("this.onResponseHook"),
    once: true,
  },
  {
    // Nest's 404 handler: router proxy with (req, res, next).
    name: "<anonymous>",
    isOrigin: (l, source) =>
      l.handle?.length === 3 &&
      source.includes("await targetCallback(req, res, next)"),
    once: true,
  },
  {
    // Nest's error handler: router proxy with (err, req, res, next).
    name: "<anonymous>",
    isOrigin: (l, source) =>
      l.handle?.length === 4 &&
      source.includes("await targetCallback(err, req, res, next)"),
    once: true,
  },
];

/** Returns the router layers without a `route` that are not in `KNOWN_MIDDLEWARE`. */
export function listUnknownMiddleware(app: INestApplication): UnknownLayer[] {
  const instance = app.getHttpAdapter().getInstance() as {
    router: { stack: RouterLayer[] };
  };
  const unknown: UnknownLayer[] = [];
  const seen = new Set<KnownLayer>();
  instance.router.stack.forEach((layer, index) => {
    if (layer.route) return;
    const name = layer.name || "<anonymous>";
    const source = layer.handle?.toString() ?? "";
    const match = KNOWN_MIDDLEWARE.find(
      (k) =>
        k.name === name &&
        !(k.once && seen.has(k)) &&
        k.isOrigin(layer, source),
    );
    if (match) seen.add(match);
    else unknown.push({ name, index });
  });
  return unknown;
}
