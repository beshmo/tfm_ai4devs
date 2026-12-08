import {
  Body,
  Controller,
  INestApplication,
  Post,
  Get,
  Module,
} from "@nestjs/common";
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

@Module({ controllers: [ProbeController] })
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
});
