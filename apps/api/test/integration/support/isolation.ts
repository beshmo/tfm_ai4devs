import { INestApplication } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { SEED_USERS, runSeed } from "../../../prisma/seed";
import { resetDatabase } from "../database";
import { createIntegrationApp } from "./integration-app";
import { seedPasswordsFrom } from "./seed-passwords";

type Verb = "get" | "post" | "put" | "patch" | "delete";

/** A seed user with a logged-in session: each verb sends that user's cookie. */
export type UserClient = Record<Verb, (path: string) => request.Test> & {
  /** The `sid=...` cookie pair of this user's session (not a credential). */
  readonly cookie: string;
};

export interface IsolationContext {
  app: INestApplication;
  as: { demo: UserClient; demo2: UserClient };
  ids: typeof SEED_USERS;
  close(): Promise<void>;
}

/**
 * Starts the full app on a clean throwaway database, seeds `demo` and `demo2`
 * and logs both in. Passwords come from `seedPasswordsFrom(process.env)` and are
 * neither logged nor exposed in the context.
 *
 * Usage in a story's `test/integration/isolation/<resource>.int-spec.ts`:
 * `const ctx = await createIsolationContext()` in `beforeEach`, `ctx.close()` in
 * `afterEach`, then drive requests as `ctx.as.demo` / `ctx.as.demo2`.
 */
export async function createIsolationContext(): Promise<IsolationContext> {
  const integration = await createIntegrationApp();
  const prisma = new PrismaClient({
    datasourceUrl: process.env.TEST_DATABASE_URL,
  });
  const { app } = integration;
  try {
    await resetDatabase();
    const { demoPassword, demo2Password } = seedPasswordsFrom(process.env);
    await runSeed(prisma, { demoPassword, demo2Password });

    const login = async (
      username: "demo" | "demo2",
      password: string,
    ): Promise<UserClient> => {
      const res = await request(app.getHttpServer())
        .post("/api/auth/login")
        .send({ username, password });
      if (res.status !== 200) {
        throw new Error(`Login of ${username} failed with ${res.status}`);
      }
      const cookie = (
        res.headers["set-cookie"] as unknown as string[]
      )[0].split(";")[0];
      const verb = (v: Verb) => (path: string) =>
        request(app.getHttpServer())[v](path).set("Cookie", cookie);
      return {
        cookie,
        get: verb("get"),
        post: verb("post"),
        put: verb("put"),
        patch: verb("patch"),
        delete: verb("delete"),
      };
    };

    const [demo, demo2] = await Promise.all([
      login("demo", demoPassword),
      login("demo2", demo2Password),
    ]);
    return {
      app,
      as: { demo, demo2 },
      ids: SEED_USERS,
      close: async () => {
        await integration.close();
        await prisma.$disconnect();
      },
    };
  } catch (error) {
    await integration.close();
    await prisma.$disconnect();
    throw error;
  }
}

/**
 * Asserts the response to a foreign resource (D-8): `404` with code `NOT_FOUND`
 * and no data of the resource. Use it for every read, update and delete of a
 * record that belongs to the other user.
 */
export function expectNotFound(res: request.Response): void {
  expect(res.status).toBe(404);
  expect(res.body).toEqual({
    code: "NOT_FOUND",
    message: expect.any(String),
  });
}

export interface ExpectUnchangedOptions {
  /** Status the owner's read must return before and after. Default `200`. */
  expectedReadStatus?: number;
  /**
   * Also apply `expectNotFound` to the foreign action's response. Use it for
   * reads, updates and deletes of a resource that belongs to the other user.
   */
  expectForeignNotFound?: boolean;
}

/**
 * Reads the owner's state, runs the foreign action and reads again: the state
 * must not change. `read` runs as the owner and `act` as the other user and
 * returns its response, e.g.
 * `expectUnchanged(() => ctx.as.demo2.get("/api/x/1"), () => ctx.as.demo.delete("/api/x/1"), { expectForeignNotFound: true })`.
 *
 * It fails when it would prove nothing: the owner's read must answer
 * `expectedReadStatus` (default 200, so a mistyped path, a wrong id or the wrong
 * cookie is caught) and the foreign action must not answer 2xx.
 */
export async function expectUnchanged(
  read: () => PromiseLike<request.Response>,
  act: () => PromiseLike<request.Response>,
  options: ExpectUnchangedOptions = {},
): Promise<void> {
  const { expectedReadStatus = 200, expectForeignNotFound = false } = options;
  const before = await read();
  expect(before.status).toBe(expectedReadStatus);
  const foreign = await act();
  expect(foreign.status < 200 || foreign.status >= 300).toBe(true);
  if (expectForeignNotFound) expectNotFound(foreign);
  const after = await read();
  expect({ status: after.status, body: after.body }).toEqual({
    status: before.status,
    body: before.body,
  });
}
