import { randomBytes, randomUUID } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { ObjectiveListSchema, ObjectiveSchema } from "@diario/shared/contracts";
import * as argon2 from "argon2";
import request from "supertest";
import type { User } from "../src/domain/user/user";
import type { UserRepository } from "../src/domain/user/user-repository";
import { USER_REPOSITORY } from "../src/interface/auth/auth.tokens";
import { CLOCK } from "../src/interface/clock/clock.tokens";
import { OBJECTIVE_REPOSITORY } from "../src/interface/persistence/persistence.tokens";
import { createTestApp } from "./helpers";
import { InMemoryObjectiveRepository } from "./support/in-memory-objective-repository";

// Passwords are generated per run: no password literal lives in the repository.
const PASSWORD = randomBytes(18).toString("base64url");
const NOW = "2026-11-23T10:00:00.000Z";
const TODAY = "2026-11-23";

class InMemoryUsers implements UserRepository {
  constructor(private readonly users: User[]) {}
  async findByUsername(username: string): Promise<User | null> {
    return this.users.find((u) => u.username === username) ?? null;
  }
  async findById(id: string): Promise<User | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }
}

describe("objective endpoints", () => {
  let users: InMemoryUsers;
  let repository: InMemoryObjectiveRepository;
  let app: INestApplication;
  let cookie: string;

  const server = () => app.getHttpServer();
  const send = (method: "post" | "patch", path: string) => {
    const agent = request(server());
    return agent[method](path)
      .set("Cookie", cookie)
      .set("X-Client-Date", TODAY);
  };
  const create = () => send("post", "/api/objectives");
  const edit = (id: string) => send("patch", `/api/objectives/${id}`);
  /** An objective of the given user, stored without going through the API. */
  const stored = async (userId = "id-demo") =>
    (
      await repository.create(userId, {
        title: "Title",
        description: "Description",
        measurement: "Measurement",
      })
    ).id;
  const snapshot = () => structuredClone(repository.rows);

  const expectValidationFailed = (res: request.Response, path?: string) => {
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_FAILED");
    if (path !== undefined) {
      expect(res.body.details.map((d: { path: string }) => d.path)).toContain(
        path,
      );
    }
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
  });
  beforeEach(async () => {
    repository = new InMemoryObjectiveRepository();
    app = await createTestApp(
      new Map<unknown, unknown>([
        [USER_REPOSITORY, users],
        [OBJECTIVE_REPOSITORY, repository],
        [CLOCK, { now: () => new Date(NOW) }],
      ]),
    );
    const res = await request(server())
      .post("/api/auth/login")
      .send({ username: "demo", password: PASSWORD });
    cookie = (res.headers["set-cookie"] as unknown as string[])[0].split(
      ";",
    )[0];
  });
  afterEach(() => app.close());

  describe("POST /api/objectives", () => {
    it("creates a complete objective for the session user", async () => {
      const res = await create().send({
        title: "  Improve  the API \n",
        description: "Line one\nline two",
        measurement: "99.9%",
      });

      expect(res.status).toBe(201);
      expect(ObjectiveSchema.safeParse(res.body).success).toBe(true);
      expect(res.body).toMatchObject({
        title: "Improve  the API",
        description: "Line one\nline two",
        measurement: "99.9%",
        archived: false,
        counts: { tasks: 0, completed: 0, achievements: 0 },
      });
      expect(res.headers.location).toBe(`/api/objectives/${res.body.id}`);
      expect(repository.rows).toMatchObject([
        { id: res.body.id, userId: "id-demo" },
      ]);
    });

    it("creates an objective with only a title", async () => {
      const res = await create().send({ title: "Title" });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ description: null, measurement: null });
    });

    it("stores empty and blank optional texts as null", async () => {
      const res = await create().send({
        title: "Title",
        description: "",
        measurement: "  \n",
      });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ description: null, measurement: null });
    });

    it("accepts texts at the limit, counting emojis as one character", async () => {
      const texts = {
        title: "\u{1F600}".repeat(200),
        description: "\u{1F600}".repeat(2000),
        measurement: "\u{1F600}".repeat(2000),
      };

      const res = await create().send(texts);

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject(texts);
    });

    it("accepts two objectives with the same title", async () => {
      const first = await create().send({ title: "Same" });
      const second = await create().send({ title: "Same" });

      expect([first.status, second.status]).toEqual([201, 201]);
      expect(first.body.id).not.toBe(second.body.id);
    });

    it.each([
      ["without title", { description: "x" }, "title"],
      ["with a null title", { title: null }, "title"],
      ["with an empty title", { title: "" }, "title"],
      ["with a blank title", { title: " \t\n " }, "title"],
      ["with a long title", { title: "a".repeat(201) }, "title"],
      [
        "with a long description",
        { title: "T", description: "a".repeat(2001) },
        "description",
      ],
      [
        "with a long measurement",
        { title: "T", measurement: "a".repeat(2001) },
        "measurement",
      ],
      ["with an unknown property", { title: "T", userId: "x" }, "userId"],
      ["with an id", { title: "T", id: randomUUID() }, "id"],
      ["with archived", { title: "T", archived: true }, "archived"],
      ["with NUL", { title: "a\u0000" }, "title"],
      [
        "with a lone surrogate",
        { title: "T", measurement: "\ud800" },
        "measurement",
      ],
    ])("rejects a body %s and creates nothing", async (_case, body, path) => {
      const res = await create().send(body);

      expectValidationFailed(res, path);
      expect(repository.created).toEqual([]);
    });

    it("does not repeat the received values in the error", async () => {
      const res = await create().send({
        title: `secret-value${"a".repeat(200)}`,
      });

      expectValidationFailed(res);
      expect(JSON.stringify(res.body)).not.toContain("secret-value");
    });
  });

  describe("PATCH /api/objectives/{id}", () => {
    it("changes only the present fields", async () => {
      const id = await stored();

      const res = await edit(id).send({ title: " New " });

      expect(res.status).toBe(200);
      expect(ObjectiveSchema.safeParse(res.body).success).toBe(true);
      expect(res.body).toMatchObject({
        id,
        title: "New",
        description: "Description",
        measurement: "Measurement",
      });
    });

    it("edits an archived objective, which stays archived", async () => {
      const id = await stored();
      repository.rows[0].archived = true;

      const res = await edit(id).send({ title: "New" });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ title: "New", archived: true });
    });

    it.each([null, "", "  "])("clears a text sent as %j", async (value) => {
      const id = await stored();

      const res = await edit(id).send({ description: value });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        title: "Title",
        description: null,
        measurement: "Measurement",
      });
    });

    it.each([
      ["empty", {}, undefined],
      ["with a blank title", { title: " ", description: "valid" }, "title"],
      ["with a null title", { title: null }, "title"],
      ["with an unknown property", { title: "T", archived: true }, "archived"],
      ["with NUL", { description: "\u0000" }, "description"],
      ["with a long text", { measurement: "a".repeat(2001) }, "measurement"],
    ])("rejects a body %s and changes nothing", async (_case, body, path) => {
      const id = await stored();
      const before = snapshot();

      const res = await edit(id).send(body);

      expectValidationFailed(res, path);
      expect(repository.rows).toEqual(before);
    });

    it("rejects a request without body", async () => {
      expectValidationFailed(await edit(await stored()));
    });

    it("rejects an id that is not a UUID", async () => {
      const res = await edit("not-a-uuid").send({ title: "New" });

      expectValidationFailed(res, "id");
      expect(repository.updated).toEqual([]);
    });

    it("answers the same 404 for a foreign and a missing objective", async () => {
      const id = await stored("id-demo2");
      const before = snapshot();

      const foreign = await edit(id).send({ title: "Taken" });
      const missing = await edit(randomUUID()).send({ title: "Taken" });

      expect(foreign.status).toBe(404);
      expect(foreign.body).toEqual({
        code: "NOT_FOUND",
        message: expect.any(String),
      });
      expect({ status: missing.status, body: missing.body }).toEqual({
        status: foreign.status,
        body: foreign.body,
      });
      expect(repository.rows).toEqual(before);
    });
  });

  describe("GET /api/objectives", () => {
    // A read: the request carries no `X-Client-Date`.
    const list = (path = "/api/objectives") =>
      request(server()).get(path).set("Cookie", cookie);
    const idsOf = (res: request.Response) =>
      (res.body.items as { id: string }[]).map((item) => item.id);

    it("lists active and archived objectives, the oldest first", async () => {
      const ids = [await stored(), await stored(), await stored()];
      repository.rows[1].archived = true;

      const res = await list();

      expect(res.status).toBe(200);
      expect(ObjectiveListSchema.safeParse(res.body).success).toBe(true);
      expect(idsOf(res)).toEqual(ids);
      expect(
        (res.body.items as { archived: boolean }[]).map((i) => i.archived),
      ).toEqual([false, true, false]);
    });

    it("answers an empty list to a user without objectives", async () => {
      const res = await list();

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ items: [] });
    });

    it("counts the linked tasks of each objective", async () => {
      const objectiveId = await stored();
      const task = { userId: "id-demo", objectiveId };
      repository.tasks.push(
        // T-001, T-002 and T-003.
        { ...task, status: "COMPLETED", isAchievement: true },
        { ...task, status: "IN_PROGRESS", isAchievement: true },
        { ...task, status: "PAUSED", isAchievement: false },
      );

      const res = await list();

      expect(res.body.items).toMatchObject([
        {
          id: objectiveId,
          counts: { tasks: 3, completed: 1, achievements: 2 },
        },
      ]);
    });

    it("ignores another user named in the query or a header", async () => {
      const own = await stored();
      await stored("id-demo2");

      const res = await list("/api/objectives?userId=id-demo2")
        .set("X-User-Id", "id-demo2")
        .set("X-Username", "demo2");

      expect(res.status).toBe(200);
      expect(idsOf(res)).toEqual([own]);
    });

    it("answers 401 without a session and no objective data", async () => {
      await stored();

      const res = await request(server()).get("/api/objectives");

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        code: "UNAUTHENTICATED",
        message: expect.any(String),
      });
    });
  });

  describe("errors never repeat the request", () => {
    const SENT = "SECRETO";

    it.each(['{"title": SECRETO}', "SECRETO", '{"SECRETO": '])(
      "answers a fixed message to the malformed body %s",
      async (body) => {
        const res = await create()
          .set("Content-Type", "application/json")
          .send(body);

        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          code: "VALIDATION_FAILED",
          message: "Request body is not valid JSON",
        });
      },
    );

    it.each([
      ["patch", true],
      ["patch", false],
      ["put", true],
      ["put", false],
    ] as const)(
      "answers a fixed message to a badly encoded path (%s, session: %s)",
      async (method, withSession) => {
        const req = request(server())[method](`/api/objectives/${SENT}%ZZ`);
        if (withSession) req.set("Cookie", cookie);

        const res = await req.send({ title: "Title" });

        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          code: "VALIDATION_FAILED",
          message: "Request path is not correctly encoded",
        });
        expect(repository.updated).toEqual([]);
      },
    );

    it("does not repeat the path of an unknown route", async () => {
      const res = await request(server())
        .get(`/api/${SENT}`)
        .set("Cookie", cookie);

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        code: "NOT_FOUND",
        message: "Resource not found",
      });
    });
  });

  describe.each([
    ["POST", "post", "/api/objectives"],
    ["PATCH", "patch", `/api/objectives/${randomUUID()}`],
  ] as const)("%s: checks shared by the writes", (_verb, method, path) => {
    const bare = () => request(server())[method](path);
    const nothingSaved = () => {
      expect(repository.created).toEqual([]);
      expect(repository.updated).toEqual([]);
    };

    it("answers 401 without a session, before any other check", async () => {
      const res = await bare().send({ unknown: true });

      expect(res.status).toBe(401);
      expect(res.body.code).toBe("UNAUTHENTICATED");
      nothingSaved();
    });

    it.each([
      ["missing", undefined],
      ["two days before", "2026-11-21"],
      ["two days after", "2026-11-25"],
    ])("rejects a client date that is %s", async (_case, date) => {
      const req = bare().set("Cookie", cookie);
      if (date) req.set("X-Client-Date", date);

      const res = await req.send({ title: "Title" });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("CLIENT_DATE_INVALID");
      nothingSaved();
    });

    it("rejects a body that is not JSON", async () => {
      const res = await send(method, path)
        .set("Content-Type", "text/plain")
        .send("title");

      expect(res.status).toBe(415);
      expect(res.body.code).toBe("UNSUPPORTED_MEDIA_TYPE");
      nothingSaved();
    });

    it("rejects a body over 100 kB", async () => {
      const res = await send(method, path).send({
        title: "a".repeat(101 * 1024),
      });

      expect(res.status).toBe(413);
      expect(res.body.code).toBe("PAYLOAD_TOO_LARGE");
      nothingSaved();
    });
  });
});
