import { Controller, Get, Logger, Module, Param } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { configureApp } from "../../src/interface/configure-app";
import { resetDatabase } from "./database";

const CONSTRAINT = "objective_title_not_blank";
const RECORD_TEXT = "my-private-objective";
const IMITATION = 'PostgresError { code: "99999" }';

const prisma = new PrismaClient({
  datasourceUrl: process.env.TEST_DATABASE_URL,
});
let userId: string;
/** What the database said, to check that the log had something to leak. */
let databaseMessage: string;

const WRITES: Record<string, () => PromiseLike<unknown>> = {
  "typed-client": () =>
    prisma.objective.create({
      data: { userId, title: "   ", description: RECORD_TEXT },
    }),
  "raw-sql": () => prisma.$executeRaw`
    INSERT INTO objective (user_id, title, description, updated_at)
    VALUES (${userId}::uuid, '   ', ${RECORD_TEXT}, now())`,
  // PostgreSQL quotes only the start of each value of the failing row.
  imitation: () =>
    prisma.objective.create({
      data: { userId, title: "   ", description: IMITATION },
    }),
  "duplicate-username": () =>
    prisma.appUser.create({ data: { username: "alice", passwordHash: "h" } }),
};

@Controller("db-probe")
class DatabaseProbeController {
  @Get(":write")
  async write(@Param("write") write: string): Promise<void> {
    try {
      await WRITES[write]();
    } catch (error) {
      databaseMessage = (error as Error).message;
      throw error;
    }
  }
}

@Module({ controllers: [DatabaseProbeController] })
class ProbeModule {}

describe("server log of real database errors", () => {
  let app: NestExpressApplication;
  let log: jest.SpyInstance;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ProbeModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });
  beforeEach(async () => {
    await resetDatabase();
    userId = (
      await prisma.appUser.create({
        data: { username: "alice", passwordHash: "h" },
      })
    ).id;
    databaseMessage = "";
    log = jest.spyOn(Logger.prototype, "error").mockImplementation(() => {});
  });
  afterEach(() => log.mockRestore());
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  /** Runs the write and returns what the server logged. */
  const logOf = async (write: string) => {
    const res = await request(app.getHttpServer()).get(
      `/api/db-probe/${write}`,
    );

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      code: "INTERNAL_ERROR",
      message: "Internal server error",
    });
    expect(log).toHaveBeenCalledTimes(1);
    return String(log.mock.calls[0][0]);
  };

  it.each([
    [
      "with the typed client",
      "typed-client",
      "PrismaClientUnknownRequestError SQLSTATE 23514",
      RECORD_TEXT,
    ],
    [
      "with raw SQL",
      "raw-sql",
      "PrismaClientKnownRequestError P2010 SQLSTATE 23514",
      RECORD_TEXT,
    ],
    [
      "on a row that imitates an error code",
      "imitation",
      "PrismaClientUnknownRequestError SQLSTATE 23514",
      "99999",
    ],
  ])(
    "logs the SQLSTATE of a violated check %s",
    async (_case, write, firstLine, rowText) => {
      const logged = await logOf(write);

      expect(databaseMessage).toContain(rowText);
      expect(logged.split("\n")[0]).toBe(firstLine);
      for (const secret of [rowText, CONSTRAINT, "Failing row", userId]) {
        expect(logged).not.toContain(secret);
      }
    },
  );

  it("logs the Prisma code of a repeated username, without SQLSTATE", async () => {
    const logged = await logOf("duplicate-username");

    expect(logged.split("\n")[0]).toBe("PrismaClientKnownRequestError P2002");
    expect(logged).not.toContain("SQLSTATE");
    expect(logged).not.toContain("alice");
  });
});
