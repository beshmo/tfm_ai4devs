import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { createTestApp } from "./helpers";

describe("GET /api/health", () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it("responds 200 with status ok and no session", async () => {
    const res = await request(app.getHttpServer()).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("responds 404 NOT_FOUND for an unknown route", async () => {
    const res = await request(app.getHttpServer()).get("/api/nope");

    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
    expect(res.body.stack).toBeUndefined();
  });
});
