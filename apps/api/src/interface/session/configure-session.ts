import { INestApplication } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import session from "express-session";
import { SESSION_CONFIG, SESSION_STORE } from "../auth/auth.tokens";
import type { SessionConfig } from "./session-config";
import "./session-data";

/**
 * Idle timeout of RF-1. `test/session-expiry.e2e-spec.ts` (in-memory store) and
 * `test/integration/session-expiry.int-spec.ts` (PostgreSQL) prove it with a faked clock.
 */
export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const SESSION_COOKIE_NAME = "sid";
export const SESSION_COOKIE_PATH = "/api";

/** Mounts `express-session` with the store and settings provided by `AuthModule`. */
export function configureSession(app: INestApplication): void {
  const express = app as NestExpressApplication;
  const config = app.get<SessionConfig>(SESSION_CONFIG);
  const store = app.get<session.Store>(SESSION_STORE);

  // The API is only reachable through a proxy (nginx, Ingress): trust one hop so
  // `X-Forwarded-Proto` marks the request as HTTPS. `req.ip` then comes from the
  // proxy and is used only for the event log, never for the attempt limit.
  express.set("trust proxy", 1);
  express.use(
    session({
      name: SESSION_COOKIE_NAME,
      secret: config.secret,
      store,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      unset: "destroy",
      cookie: {
        httpOnly: true,
        sameSite: "strict",
        path: SESSION_COOKIE_PATH,
        secure: config.secure,
        maxAge: SESSION_IDLE_TIMEOUT_MS,
      },
    }),
  );
}
