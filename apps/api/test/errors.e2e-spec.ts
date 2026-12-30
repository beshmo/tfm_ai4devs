import {
  Body,
  Controller,
  INestApplication,
  Post,
  Get,
  Logger,
  Module,
  Param,
} from "@nestjs/common";
import { Gunzip, gzipSync } from "node:zlib";
import { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { configureApp } from "../src/interface/configure-app";

@Controller("probe")
class ProbeController {
  @Post()
  echo(@Body() body: unknown): unknown {
    return { received: body };
  }

  @Get("boom")
  boom(): never {
    throw new Error("secret internal detail at /srv/app/db.ts");
  }
}

// Stands for the text of a user record inside a database error message, including a
// line that looks like a stack frame.
const RECORD_TEXT = "my-private-objective";
const DATABASE_MESSAGE = `Failing row contains (${RECORD_TEXT}\n    at ${RECORD_TEXT}.ts:1:1)`;

/** An error shaped like the Prisma ones: the stack starts with name and message. */
function databaseError(code?: string): Error {
  const error = new Error(DATABASE_MESSAGE);
  error.name = "PrismaClientUnknownRequestError";
  error.stack = `${error.name}: ${error.message}\n    at Repository.save (/app/dist/repository.js:10:5)`;
  return Object.assign(error, code ? { code } : {});
}

const CONSTRAINT = "objective_title_not_blank";
const UNKNOWN_REQUEST = "PrismaClientUnknownRequestError";
const KNOWN_REQUEST = "PrismaClientKnownRequestError";

/** The message Prisma 6 builds for an error of the connector, as PostgreSQL sent it. */
function connectorMessage(code: string, detail: string): string {
  return [
    "Invalid `prisma.objective.create()` invocation:",
    "",
    "",
    "Error occurred during query execution:",
    `ConnectorError(ConnectorError { user_facing_error: None, kind: QueryError(PostgresError { code: "${code}", message: "new row for relation \\"objective\\" violates check constraint \\"${CONSTRAINT}\\"", severity: "ERROR", detail: Some("${detail}"), column: None, hint: None }), transient: false })`,
  ].join("\n");
}

const ROW = `Failing row contains (${RECORD_TEXT}).`;

interface PrismaErrorShape {
  name: string;
  message?: string;
  code?: string;
  meta?: unknown;
}

const rawQuery = (meta?: unknown): PrismaErrorShape => ({
  name: KNOWN_REQUEST,
  code: "P2010",
  meta,
});

/** Errors that must be logged with `SQLSTATE 23514`, and what must stay out. */
const WITH_SQLSTATE: Record<
  string,
  { error: PrismaErrorShape; firstLine: string; secrets: string[] }
> = {
  "check-constraint": {
    error: { name: UNKNOWN_REQUEST, message: connectorMessage("23514", ROW) },
    firstLine: `${UNKNOWN_REQUEST} SQLSTATE 23514`,
    secrets: [],
  },
  "escaped-imitation": {
    error: {
      name: UNKNOWN_REQUEST,
      message: connectorMessage(
        "23514",
        `${ROW} PostgresError { code: \\"99999\\" }`,
      ),
    },
    firstLine: `${UNKNOWN_REQUEST} SQLSTATE 23514`,
    secrets: ["99999"],
  },
  "unescaped-imitation": {
    error: {
      name: UNKNOWN_REQUEST,
      message: connectorMessage(
        "23514",
        `${ROW} PostgresError { code: "99999" }`,
      ),
    },
    firstLine: `${UNKNOWN_REQUEST} SQLSTATE 23514`,
    secrets: ["99999"],
  },
  "raw-query": {
    error: {
      ...rawQuery({ code: "23514", message: `${ROW} ${CONSTRAINT}` }),
      message: `Raw query failed. Code: \`23514\`. Message: \`${ROW} ${CONSTRAINT}\``,
    },
    firstLine: `${KNOWN_REQUEST} P2010 SQLSTATE 23514`,
    secrets: [],
  },
};

/** Errors that must be logged without any SQLSTATE, and what must stay out. */
const WITHOUT_SQLSTATE: Record<
  string,
  { error: PrismaErrorShape; firstLine: string; secrets: string[] }
> = {
  ...Object.fromEntries(
    (
      [
        ["no-meta", undefined, []],
        ["null-meta", null, []],
        ["lowercase", { code: "23p01" }, ["23p01"]],
        ["4-characters", { code: "2351" }, ["2351"]],
        ["6-characters", { code: "235144" }, ["235144"]],
        ["trailing-line-break", { code: "23514\n" }, ["23514"]],
        ["leading-line-break", { code: "\n23514" }, ["23514"]],
        ["number", { code: 23514 }, ["23514"]],
        ["array", { code: ["23514"] }, ["23514"]],
      ] as [string, unknown, string[]][]
    ).map(([id, meta, secrets]) => [
      id,
      {
        error: rawQuery(meta),
        firstLine: `${KNOWN_REQUEST} P2010`,
        secrets,
      },
    ]),
  ),
  "invalid-first-code": {
    error: {
      name: UNKNOWN_REQUEST,
      message: connectorMessage(
        "2351x",
        `${ROW} PostgresError { code: "23514" }`,
      ),
    },
    firstLine: UNKNOWN_REQUEST,
    secrets: ["2351x", "23514"],
  },
  "unique-violation": {
    error: {
      name: KNOWN_REQUEST,
      code: "P2002",
      meta: { code: "23505", target: [CONSTRAINT] },
    },
    firstLine: `${KNOWN_REQUEST} P2002`,
    secrets: ["23505"],
  },
  "validation-error": {
    error: {
      name: "PrismaClientValidationError",
      message: `Invalid argument: { title: 'PostgresError { code: "99999" }' }`,
    },
    firstLine: "PrismaClientValidationError",
    secrets: ["99999"],
  },
};

@Controller("db-probe")
class DatabaseProbeController {
  @Get("boom")
  boom(): never {
    throw databaseError();
  }

  @Get("coded")
  coded(): never {
    throw databaseError("P2000");
  }

  @Get("shaped/:id")
  shaped(@Param("id") id: string): never {
    const { error } = { ...WITH_SQLSTATE, ...WITHOUT_SQLSTATE }[id];
    const { name, message = DATABASE_MESSAGE, ...fields } = error;
    const thrown = new Error(message);
    thrown.name = name;
    thrown.stack = `${name}: ${message}\n    at Repository.save (/app/dist/repository.js:10:5)`;
    throw Object.assign(thrown, fields);
  }

  /** The stack no longer contains the current message. */
  @Get("rewritten")
  rewritten(): never {
    const error = databaseError();
    error.message = "another message";
    throw error;
  }
}

@Module({ controllers: [ProbeController, DatabaseProbeController] })
class ProbeModule {}

describe("error handling and request limits", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ProbeModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("responds 413 PAYLOAD_TOO_LARGE for a JSON body over 100 kB", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/probe")
      .send({ text: "a".repeat(101 * 1024) });

    expect(res.status).toBe(413);
    expect(res.body.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("accepts a JSON body of exactly 100 kB", async () => {
    const overhead = JSON.stringify({ text: "" }).length;
    const body = JSON.stringify({ text: "a".repeat(100 * 1024 - overhead) });
    expect(Buffer.byteLength(body)).toBe(100 * 1024);

    const res = await request(app.getHttpServer())
      .post("/api/probe")
      .set("Content-Type", "application/json")
      .send(body);

    expect(res.status).toBe(201);
  });

  it("responds 413 for a JSON body one byte over 100 kB", async () => {
    const overhead = JSON.stringify({ text: "" }).length;
    const body = JSON.stringify({
      text: "a".repeat(100 * 1024 - overhead + 1),
    });
    expect(Buffer.byteLength(body)).toBe(100 * 1024 + 1);

    const res = await request(app.getHttpServer())
      .post("/api/probe")
      .set("Content-Type", "application/json")
      .send(body);

    expect(res.status).toBe(413);
    expect(res.body.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("accepts a JSON body below the limit", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/probe")
      .send({ text: "a".repeat(90 * 1024) });

    expect(res.status).toBe(201);
  });

  it("responds 415 UNSUPPORTED_MEDIA_TYPE for a non-JSON body", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/probe")
      .set("Content-Type", "text/plain")
      .send("hello");

    expect(res.status).toBe(415);
    expect(res.body.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });

  it("does not reject a JSON write that has a body", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/probe")
      .send({ ok: true });

    expect(res.status).toBe(201);
  });

  it("responds 400 VALIDATION_FAILED for malformed JSON", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/probe")
      .set("Content-Type", "application/json")
      .send("{not json");

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_FAILED");
  });

  it("responds 500 INTERNAL_ERROR without leaking the original error", async () => {
    const res = await request(app.getHttpServer()).get("/api/probe/boom");

    expect(res.status).toBe(500);
    expect(res.body.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(res.body)).not.toContain("secret internal detail");
    expect(res.body.stack).toBeUndefined();
  });

  describe("server log", () => {
    let log: jest.SpyInstance;
    beforeEach(() => {
      log = jest.spyOn(Logger.prototype, "error").mockImplementation(() => {});
    });
    afterEach(() => log.mockRestore());

    const logged = () => log.mock.calls.flat().map(String).join("\n");
    const get = (path: string) => request(app.getHttpServer()).get(path);

    it("keeps the message of a database error out of the response and the log", async () => {
      const res = await get("/api/db-probe/boom");

      expect(res.status).toBe(500);
      expect(res.body.code).toBe("INTERNAL_ERROR");
      expect(JSON.stringify(res.body)).not.toContain(RECORD_TEXT);
      expect(logged()).not.toContain(RECORD_TEXT);
      expect(logged()).toContain("PrismaClientUnknownRequestError");
      expect(logged()).toContain(
        "at Repository.save (/app/dist/repository.js:10:5)",
      );
    });

    it("logs the code of a database error that has one", async () => {
      await get("/api/db-probe/coded");

      expect(logged()).toContain("P2000");
      expect(logged()).not.toContain(RECORD_TEXT);
    });

    it("logs no stack line it cannot tell apart from the message", async () => {
      await get("/api/db-probe/rewritten");

      expect(logged()).toContain("PrismaClientUnknownRequestError");
      expect(logged()).not.toContain(RECORD_TEXT);
    });

    it.each([
      ...Object.entries(WITH_SQLSTATE),
      ...Object.entries(WITHOUT_SQLSTATE),
    ])(
      "logs only the type, the codes and the positions of the %s error",
      async (id, { firstLine, secrets }) => {
        const res = await get(`/api/db-probe/shaped/${id}`);

        expect(res.status).toBe(500);
        expect(res.body).toEqual({
          code: "INTERNAL_ERROR",
          message: "Internal server error",
        });
        expect(logged().split("\n")).toEqual([
          firstLine,
          "    at Repository.save (/app/dist/repository.js:10:5)",
        ]);
        for (const secret of [RECORD_TEXT, CONSTRAINT, ...secrets]) {
          expect(logged()).not.toContain(secret);
        }
      },
    );

    it("keeps message and stack of any other unexpected error", async () => {
      const res = await get("/api/probe/boom");

      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain("secret internal detail");
      expect(logged()).toContain("secret internal detail at /srv/app/db.ts");
      expect(logged()).toMatch(/\n\s+at /);
    });
  });

  describe("body charset and content encoding", () => {
    let log: jest.SpyInstance;
    beforeEach(() => {
      log = jest.spyOn(Logger.prototype, "error").mockImplementation(() => {});
    });
    afterEach(() => log.mockRestore());

    /** Sends the bytes as they are: supertest would turn a Buffer into JSON. */
    const post = (body: Buffer, headers: Record<string, string> = {}) =>
      request(app.getHttpServer())
        .post("/api/probe")
        .set("Content-Type", "application/json")
        .set(headers)
        .serialize((raw) => raw)
        .send(body);

    const JSON_BODY = JSON.stringify({ text: "SECRETO" });
    const gzip = { "Content-Encoding": "gzip" };

    it.each<[string, Record<string, string>]>([
      [
        "charset iso-8859-1",
        { "Content-Type": "application/json; charset=iso-8859-1" },
      ],
      ["charset foo", { "Content-Type": "application/json; charset=foo" }],
      [
        "charset utf-foo",
        { "Content-Type": "application/json; charset=utf-foo" },
      ],
      ["content encoding foo", { "Content-Encoding": "foo" }],
    ])(
      "responds 415 to the unsupported %s without logging",
      async (_case, headers) => {
        const res = await post(Buffer.from(JSON_BODY), headers);

        expect(res.status).toBe(415);
        expect(res.body).toEqual({
          code: "UNSUPPORTED_MEDIA_TYPE",
          message: "Unsupported Media Type",
        });
        expect(log).not.toHaveBeenCalled();
      },
    );

    it.each([
      ["is not gzip", Buffer.from(JSON_BODY)],
      ["is a truncated gzip", gzipSync(JSON_BODY).subarray(0, -10)],
    ])(
      "responds 400 to a gzip body that %s without logging",
      async (_case, body) => {
        const res = await post(body, gzip);

        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          code: "VALIDATION_FAILED",
          message: "Request body could not be read",
        });
        expect(log).not.toHaveBeenCalled();
      },
    );

    it.each<[string, Buffer, Record<string, string>]>([
      ["a gzip body", gzipSync(JSON.stringify({ text: "é" })), gzip],
      [
        "a utf-16 body",
        Buffer.from(`\ufeff${JSON.stringify({ text: "é" })}`, "utf16le"),
        { "Content-Type": "application/json; charset=utf-16" },
      ],
      [
        "a utf-7 body",
        Buffer.from('{"text":"+AOk-"}'),
        { "Content-Type": "application/json; charset=utf-7" },
      ],
    ])("decodes %s", async (_case, body, headers) => {
      const res = await post(body, headers);

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ received: { text: "é" } });
    });

    it("responds 500 and logs when decompressing runs out of memory", async () => {
      // `zlib.createGunzip` is read-only, so the fault goes into the stream it builds.
      const spy = jest
        .spyOn(Gunzip.prototype, "_transform")
        .mockImplementation((_chunk, _encoding, callback) =>
          callback(
            Object.assign(new Error("out of memory"), { code: "Z_MEM_ERROR" }),
          ),
        );

      try {
        const res = await post(gzipSync(JSON_BODY), gzip);

        expect(spy).toHaveBeenCalled();
        expect(res.status).toBe(500);
        expect(res.body).toEqual({
          code: "INTERNAL_ERROR",
          message: "Internal server error",
        });
        expect(log).toHaveBeenCalledTimes(1);
      } finally {
        spy.mockRestore();
      }
    });

    it("responds 413 to a gzip body over 100 kB once decompressed", async () => {
      const body = gzipSync(JSON.stringify({ text: "a".repeat(101 * 1024) }));
      expect(body.length).toBeLessThan(100 * 1024);

      const res = await post(body, gzip);

      expect(res.status).toBe(413);
      expect(res.body.code).toBe("PAYLOAD_TOO_LARGE");
    });
  });

  // Nest's own form parser reads a request that declares `Content-Length: 0`, which the
  // content type check lets through.
  describe("empty form request", () => {
    let log: jest.SpyInstance;
    beforeEach(() => {
      log = jest.spyOn(Logger.prototype, "error").mockImplementation(() => {});
    });
    afterEach(() => log.mockRestore());

    const post = (headers: Record<string, string> = {}) =>
      request(app.getHttpServer())
        .post("/api/probe")
        .set("Content-Type", "application/x-www-form-urlencoded")
        .set("Content-Length", "0")
        .set(headers);

    it.each<[string, Record<string, string>, number, object]>([
      [
        "an unsupported charset",
        { "Content-Type": "application/x-www-form-urlencoded; charset=foo" },
        415,
        {
          code: "UNSUPPORTED_MEDIA_TYPE",
          message: "Unsupported Media Type",
        },
      ],
      [
        "an unsupported content encoding",
        { "Content-Encoding": "foo" },
        415,
        {
          code: "UNSUPPORTED_MEDIA_TYPE",
          message: "Unsupported Media Type",
        },
      ],
      [
        "an empty body declared as gzip",
        { "Content-Encoding": "gzip" },
        400,
        {
          code: "VALIDATION_FAILED",
          message: "Request body could not be read",
        },
      ],
    ])("rejects %s without logging", async (_case, headers, status, body) => {
      const res = await post(headers);

      expect(res.status).toBe(status);
      expect(res.body).toEqual(body);
      expect(log).not.toHaveBeenCalled();
    });

    it("accepts it without those headers", async () => {
      const res = await post();

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ received: {} });
    });

    it("accepts an empty POST without Content-Type", async () => {
      const res = await request(app.getHttpServer()).post("/api/probe");

      expect(res.status).toBe(201);
      expect(res.body).toEqual({});
    });

    it("responds 415 to a form with content", async () => {
      const res = await request(app.getHttpServer())
        .post("/api/probe")
        .type("form")
        .send("text=SECRETO");

      expect(res.status).toBe(415);
      expect(res.body).toEqual({
        code: "UNSUPPORTED_MEDIA_TYPE",
        message: "Unsupported Media Type",
      });
      expect(log).not.toHaveBeenCalled();
    });
  });
});
