import { randomBytes } from "node:crypto";
import {
  Body,
  Controller,
  INestApplication,
  Param,
  Patch,
} from "@nestjs/common";
import * as argon2 from "argon2";
import type { CalendarDate } from "@diario/shared/kernel";
import request from "supertest";
import { z } from "zod";
import type { User } from "../src/domain/user/user";
import type { UserRepository } from "../src/domain/user/user-repository";
import { USER_REPOSITORY } from "../src/interface/auth/auth.tokens";
import { ClientDate } from "../src/interface/client-date/client-date.decorator";
import { CLOCK } from "../src/interface/clock/clock.tokens";
import { ZodValidationPipe } from "../src/interface/validation/zod-validation.pipe";
import { createTestApp } from "./helpers";
import {
  listRegisteredRoutes,
  materializePath,
} from "./support/registered-routes";

const ParamSchema = z.strictObject({ id: z.guid() });
const BodySchema = z.strictObject({ text: z.string() });

/** Test-only: a new write that declares nothing about the client date. */
@Controller("date-probe")
class DateProbeController {
  @Patch(":id")
  write(
    @Param(new ZodValidationPipe(ParamSchema)) _params: unknown,
    @Body(new ZodValidationPipe(BodySchema)) body: unknown,
    @ClientDate() clientDate: CalendarDate,
  ) {
    return { received: body, clientDate };
  }
}

// Passwords are generated per run: no password literal lives in the repository.
const PASSWORD = randomBytes(18).toString("base64url");
const NOW = "2026-11-23T23:59:59.000Z";
const VALID_DATE = "2026-11-23";
const VALID_PATH = "/api/date-probe/3f2b1c9a-5d4e-4f6a-8b7c-1a2b3c4d5e6f";
const INVALID_PATH = "/api/date-probe/not-a-uuid";

class InMemoryUsers implements UserRepository {
  constructor(private readonly users: User[]) {}
  async findByUsername(username: string): Promise<User | null> {
    return this.users.find((u) => u.username === username) ?? null;
  }
  async findById(id: string): Promise<User | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }
}

describe("X-Client-Date", () => {
  let app: INestApplication;
  let users: InMemoryUsers;
  let cookie: string;

  const server = () => app.getHttpServer();
  const login = () =>
    request(server())
      .post("/api/auth/login")
      .send({ username: "demo", password: PASSWORD });
  const cookieOf = (res: request.Response): string =>
    (res.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
  /** A write with a session; `date` `undefined` sends no header. */
  const write = (date?: string, path = VALID_PATH) => {
    const req = request(server()).patch(path).set("Cookie", cookie);
    return date === undefined ? req : req.set("X-Client-Date", date);
  };

  const expectInvalidDate = (res: request.Response) => {
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      code: "CLIENT_DATE_INVALID",
      message: "X-Client-Date is missing or out of range",
    });
  };

  beforeAll(async () => {
    const passwordHash = await argon2.hash(PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 1024,
      timeCost: 1,
      parallelism: 1,
    });
    users = new InMemoryUsers([
      { id: "id-demo", username: "demo", passwordHash },
    ]);
    app = await createTestApp(
      new Map<unknown, unknown>([
        [USER_REPOSITORY, users],
        [CLOCK, { now: () => new Date(NOW) }],
      ]),
      [DateProbeController],
    );
    cookie = cookieOf(await login());
  });
  afterAll(() => app.close());

  describe("writes", () => {
    it.each(["2026-11-22", "2026-11-23", "2026-11-24"])(
      "accepts %s",
      async (date) => {
        const res = await write(date).send({ text: "x" });

        expect(res.status).toBe(200);
        expect(res.body.clientDate).toBe(date);
      },
    );

    it.each([
      ["missing", undefined],
      ["empty", ""],
      ["malformed", "2026-2-3"],
      ["a timestamp", "2026-11-23T10:00:00Z"],
      ["a day that does not exist", "2026-02-30"],
      ["two days before", "2026-11-21"],
      ["two days after", "2026-11-25"],
    ])("rejects a date that is %s", async (_case, date) => {
      expectInvalidDate(await write(date).send({ text: "x" }));
    });

    it("rejects a repeated header", async () => {
      const res = await write()
        .set("X-Client-Date", [VALID_DATE, VALID_DATE] as unknown as string)
        .send({ text: "x" });

      expectInvalidDate(res);
    });

    it("does not repeat the received value", async () => {
      const res = await write("secret-value").send({ text: "x" });

      expectInvalidDate(res);
      expect(JSON.stringify(res.body)).not.toContain("secret-value");
    });
  });

  describe("check order", () => {
    it("checks the session before the date", async () => {
      const res = await request(server()).patch(INVALID_PATH).send({ bad: 1 });

      expect(res.status).toBe(401);
      expect(res.body.code).toBe("UNAUTHENTICATED");
    });

    it("checks the date before the path and the body", async () => {
      expectInvalidDate(await write(undefined, INVALID_PATH).send({ bad: 1 }));
    });

    it("validates the path and the body once the date is right", async () => {
      const res = await write(VALID_DATE, INVALID_PATH).send({ bad: 1 });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_FAILED");
    });

    it("rejects a body that is not JSON before looking at the date", async () => {
      const res = await write().set("Content-Type", "text/plain").send("hello");

      expect(res.status).toBe(415);
      expect(res.body.code).toBe("UNSUPPORTED_MEDIA_TYPE");
    });

    it("rejects malformed JSON before looking at the date", async () => {
      const res = await write()
        .set("Content-Type", "application/json")
        .send("{not json");

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_FAILED");
    });

    it("rejects an unreadable body before the session and the date", async () => {
      const res = await request(server())
        .patch(VALID_PATH)
        .set("Content-Type", "application/json")
        .set("Content-Encoding", "gzip")
        .serialize((raw) => raw)
        .send(Buffer.from("not gzip SECRETO"));

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        code: "VALIDATION_FAILED",
        message: "Request body could not be read",
      });
    });

    it("rejects a badly encoded path before the session and the date", async () => {
      const res = await request(server()).patch("/api/date-probe/%ZZ").send({});

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_FAILED");
    });

    it("rejects a body over 100 kB before looking at the date", async () => {
      const res = await write().send({ text: "a".repeat(101 * 1024) });

      expect(res.status).toBe(413);
      expect(res.body.code).toBe("PAYLOAD_TOO_LARGE");
    });
  });

  describe.each([
    ["without the header", undefined],
    ["with an invalid header", "garbage"],
  ])("operations without client date, %s", (_case, date) => {
    const withDate = (req: request.Test) =>
      date === undefined ? req : req.set("X-Client-Date", date);

    it("serves login, me, logout and health", async () => {
      const loggedIn = await withDate(login());
      expect(loggedIn.status).toBe(200);
      const own = cookieOf(loggedIn);

      const me = await withDate(
        request(server()).get("/api/auth/me").set("Cookie", own),
      );
      expect(me.status).toBe(200);
      const out = await withDate(
        request(server()).post("/api/auth/logout").set("Cookie", own),
      );
      expect(out.status).toBe(204);
      const health = await withDate(request(server()).get("/api/health"));
      expect(health.status).toBe(200);
    });
  });

  describe("route coverage", () => {
    const READS = ["GET", "HEAD", "OPTIONS"];

    it("requires the date on every registered write outside /api/auth", async () => {
      // The real app, without the probe, so that only its own routes count.
      const real = await createTestApp(
        new Map<unknown, unknown>([[USER_REPOSITORY, users]]),
      );
      try {
        const own = cookieOf(
          await request(real.getHttpServer())
            .post("/api/auth/login")
            .send({ username: "demo", password: PASSWORD }),
        );
        const writes = listRegisteredRoutes(real).filter(
          (r) => !READS.includes(r.method) && !r.path.startsWith("/api/auth/"),
        );
        expect(writes.length).toBeGreaterThanOrEqual(2);

        for (const route of writes) {
          const agent = request(real.getHttpServer()) as unknown as Record<
            string,
            (url: string) => request.Test
          >;
          const res = await agent[route.method.toLowerCase()](
            materializePath(route.path),
          )
            .set("Cookie", own)
            .set("Content-Type", "application/json")
            .send({});

          expect({ route, code: res.body.code }).toEqual({
            route,
            code: "CLIENT_DATE_INVALID",
          });
        }
      } finally {
        await real.close();
      }
    });
  });
});
