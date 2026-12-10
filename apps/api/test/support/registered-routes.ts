import { INestApplication } from "@nestjs/common";
import request from "supertest";

export interface RouteKey {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
}

interface RouterLayer {
  route?: { path: string; methods: Record<string, boolean | undefined> };
}

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const FILLER = "x";

/**
 * Lists the routes registered in the running app, read from the Express router
 * (not from a hand-written list), so routes added by later stories are covered
 * automatically. An `@All()` route (`_all`) is expanded to GET and POST.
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
      ? (["GET", "POST"] as const)
      : METHODS.filter((m) => methods[m.toLowerCase()]);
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
    const url = materializePath(route.path);
    const agent = request(app.getHttpServer());
    const call =
      route.method === "GET"
        ? agent.get(url)
        : agent[
            route.method.toLowerCase() as "post" | "put" | "patch" | "delete"
          ](url)
            .set("Content-Type", "application/json")
            .send({});
    const res = await call;
    const cookies =
      (res.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
    const setsSession = cookies.some((c) => c.startsWith("sid="));
    const unauthenticated =
      res.status === 401 && res.body?.code === "UNAUTHENTICATED";
    if (!unauthenticated || setsSession) open.push(route);
  }
  return open;
}
