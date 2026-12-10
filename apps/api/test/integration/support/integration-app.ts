import { randomBytes } from "node:crypto";
import { INestApplication } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AppModule } from "../../../src/app.module";
import { configureApp } from "../../../src/interface/configure-app";
import { configureSession } from "../../../src/interface/session/configure-session";

export interface IntegrationApp {
  app: INestApplication;
  /** Closes the app and restores `process.env` as it was before the app started. */
  close(): Promise<void>;
}

/**
 * Boots the full `AppModule` (sessions on `connect-pg-simple`) against the
 * throwaway database created by the integration `globalSetup`. The session
 * secret is random per call and the cookie is not `Secure` (supertest uses HTTP).
 */
export async function createIntegrationApp(): Promise<IntegrationApp> {
  const previousEnv = { ...process.env };
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.SESSION_SECRET = randomBytes(32).toString("base64url");
  process.env.SESSION_COOKIE_SECURE = "false";
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  configureSession(app);
  await app.init();
  return {
    app,
    close: async () => {
      await app.close();
      process.env = previousEnv;
    },
  };
}
