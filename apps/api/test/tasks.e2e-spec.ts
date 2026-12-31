import { randomBytes } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { TaskListSchema } from "@diario/shared/contracts";
import * as argon2 from "argon2";
import request from "supertest";
import type { User } from "../src/domain/user/user";
import type { UserRepository } from "../src/domain/user/user-repository";
import { USER_REPOSITORY } from "../src/interface/auth/auth.tokens";
import { TASK_REPOSITORY } from "../src/interface/persistence/persistence.tokens";
import { createTestApp } from "./helpers";
import { InMemoryTaskRepository } from "./support/in-memory-task-repository";

// Passwords are generated per run: no password literal lives in the repository.
const PASSWORD = randomBytes(18).toString("base64url");
const OBJECTIVE = {
  id: "3f2b1c9a-5d4e-4f6a-8b7c-1a2b3c4d5e6f",
  title: "Objective",
  archived: false,
};

class InMemoryUsers implements UserRepository {
  constructor(private readonly users: User[]) {}
  async findByUsername(username: string): Promise<User | null> {
    return this.users.find((u) => u.username === username) ?? null;
  }
  async findById(id: string): Promise<User | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }
}

interface ListedTask {
  code: string;
  title: string;
  lastActivityOn: string | null;
  entryCount: number;
}

describe("task endpoints", () => {
  let users: InMemoryUsers;
  let repository: InMemoryTaskRepository;
  let app: INestApplication;
  let cookie: string;

  const server = () => app.getHttpServer();
  const list = (query = "") =>
    request(server()).get(`/api/tasks${query}`).set("Cookie", cookie);
  /** Adds a task of the session user; only the number is needed. */
  const addTask = (
    number: number,
    data: Partial<Parameters<InMemoryTaskRepository["addTask"]>[1]> = {},
  ) =>
    repository.addTask("id-demo", {
      number,
      title: `Task ${number}`,
      ...data,
    });
  const addEntry = (date: string, ...numbers: number[]) =>
    repository.addEntry("id-demo", date, ...numbers);
  const listedTasks = async (): Promise<ListedTask[]> => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(TaskListSchema.safeParse(res.body).success).toBe(true);
    return res.body.items;
  };
  const codesOf = (tasks: ListedTask[]) => tasks.map((task) => task.code);

  beforeAll(async () => {
    const passwordHash = await argon2.hash(PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 1024,
      timeCost: 1,
      parallelism: 1,
    });
    users = new InMemoryUsers([
      { id: "id-demo", username: "demo", passwordHash },
      { id: "id-demo2", username: "demo2", passwordHash },
    ]);
  });
  beforeEach(async () => {
    repository = new InMemoryTaskRepository();
    app = await createTestApp(
      new Map<unknown, unknown>([
        [USER_REPOSITORY, users],
        [TASK_REPOSITORY, repository],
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

  describe("GET /api/tasks", () => {
    it("lists tasks in every status without a client date", async () => {
      addTask(1, { status: "IN_PROGRESS" });
      addTask(2, { status: "PAUSED", isAchievement: true });
      addTask(3, { status: "COMPLETED", completedOn: "2026-02-10" });

      const tasks = await listedTasks();

      expect(tasks).toMatchObject([
        {
          code: "T-001",
          title: "Task 1",
          status: "IN_PROGRESS",
          isAchievement: false,
        },
        {
          code: "T-002",
          title: "Task 2",
          status: "PAUSED",
          isAchievement: true,
        },
        {
          code: "T-003",
          title: "Task 3",
          status: "COMPLETED",
          isAchievement: false,
        },
      ]);
    });

    it("gives every field of a complete task and of a minimal one", async () => {
      addTask(1, {
        title: "Complete",
        status: "COMPLETED",
        completedOn: "2026-02-10",
        isAchievement: true,
        objective: OBJECTIVE,
        skills: ["PostgreSQL", "Automatización"],
        outcome: "Outcome",
        evidence: "https://example.com/report",
      });
      addTask(2, { title: "Minimal" });
      addEntry("2026-02-10", 1);

      expect(await listedTasks()).toStrictEqual([
        {
          code: "T-001",
          title: "Complete",
          status: "COMPLETED",
          completedOn: "2026-02-10",
          isAchievement: true,
          objective: OBJECTIVE,
          skills: ["PostgreSQL", "Automatización"],
          outcome: "Outcome",
          evidence: "https://example.com/report",
          lastActivityOn: "2026-02-10",
          entryCount: 1,
        },
        {
          code: "T-002",
          title: "Minimal",
          status: "IN_PROGRESS",
          completedOn: null,
          isAchievement: false,
          objective: null,
          skills: [],
          outcome: null,
          evidence: null,
          lastActivityOn: null,
          entryCount: 0,
        },
      ]);
    });

    it("keeps an archived objective", async () => {
      addTask(1, { objective: { ...OBJECTIVE, archived: true } });

      expect(await listedTasks()).toMatchObject([
        { objective: { ...OBJECTIVE, archived: true } },
      ]);
    });

    it("answers an empty list to a user without tasks", async () => {
      const res = await list();

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ items: [] });
    });

    it("orders by the most recent activity (criteria 2 and 3)", async () => {
      addTask(1);
      addTask(2);
      addTask(3);
      addEntry("2026-03-18", 1);
      addEntry("2026-03-20", 2);
      addEntry("2026-03-22", 3);
      addEntry("2026-03-01", 3);

      const tasks = await listedTasks();

      expect(codesOf(tasks)).toEqual(["T-003", "T-002", "T-001"]);
      expect(tasks[0].lastActivityOn).toBe("2026-03-22");
    });

    it("breaks ties by code and puts tasks without entries last (criteria 4 and 5)", async () => {
      addTask(10);
      addTask(9);
      addTask(8);
      addTask(5);
      addEntry("2026-03-15", 9, 5);

      const tasks = await listedTasks();

      expect(codesOf(tasks)).toEqual(["T-005", "T-009", "T-008", "T-010"]);
      expect(tasks.slice(2)).toMatchObject([
        { lastActivityOn: null, entryCount: 0 },
        { lastActivityOn: null, entryCount: 0 },
      ]);
    });

    it("counts the entries of each task (criterion 6)", async () => {
      addTask(1);
      addTask(2);
      addTask(3);
      addEntry("2026-03-01", 1, 2);
      addEntry("2026-03-02", 1);

      const tasks = await listedTasks();

      expect(tasks.map(({ code, entryCount }) => [code, entryCount])).toEqual([
        ["T-001", 2],
        ["T-002", 1],
        ["T-003", 0],
      ]);
    });

    it("ignores any query parameter", async () => {
      addTask(1, { status: "IN_PROGRESS" });
      addTask(2, { status: "PAUSED" });

      const plain = await list();
      const filtered = await list("?status=PAUSED&q=x&unknown=1");

      expect(filtered.status).toBe(200);
      expect(filtered.body.items).toHaveLength(2);
      expect(filtered.body).toEqual(plain.body);
    });

    it("never gives the tasks of another user, even naming them", async () => {
      addTask(1, { title: "Own" });
      repository.addTask("id-demo2", { number: 1, title: "Foreign" });
      repository.addTask("id-demo2", { number: 2, title: "Foreign too" });

      const responses = [
        await list(),
        await list("?userId=id-demo2"),
        await list().set("X-User-Id", "id-demo2").set("X-Username", "demo2"),
      ];

      for (const res of responses) {
        expect(res.status).toBe(200);
        expect(res.body.items.map((t: ListedTask) => t.title)).toEqual(["Own"]);
      }
    });

    it("answers 401 without a session and gives no task data", async () => {
      addTask(1);

      const res = await request(server()).get("/api/tasks");

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        code: "UNAUTHENTICATED",
        message: expect.any(String),
      });
    });
  });
});
