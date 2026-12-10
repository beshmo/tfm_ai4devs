import { randomBytes } from "node:crypto";
import { INestApplication, ModuleMetadata, Type } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { MemoryStore } from "express-session";
import { AppModule } from "../src/app.module";
import {
  SESSION_CONFIG,
  SESSION_STORE,
} from "../src/interface/auth/auth.tokens";
import { configureApp } from "../src/interface/configure-app";
import { configureSession } from "../src/interface/session/configure-session";
import { PrismaService } from "../src/infrastructure/persistence/prisma.service";

type ProviderOverrides = Map<unknown, unknown>;

/**
 * Builds the app for contract tests, which never need a database: Prisma is inert,
 * the session store is in memory and the session config uses a random secret.
 * Pass `overrides` (provider token to replacement value) to replace other providers
 * and `extraControllers` to register probe controllers next to the real ones.
 * `beforeInit` runs just before `init()`, e.g. to mount raw middleware in a meta-test.
 * `extraImports` adds test modules next to `AppModule`, e.g. one that registers middleware
 * through `NestModule.configure()`.
 */
export async function createTestApp(
  overrides: ProviderOverrides = new Map(),
  extraControllers: Type<unknown>[] = [],
  beforeInit?: (app: INestApplication) => void,
  extraImports: NonNullable<ModuleMetadata["imports"]> = [],
): Promise<INestApplication> {
  const defaults: ProviderOverrides = new Map<unknown, unknown>([
    [PrismaService, {}],
    [SESSION_STORE, new MemoryStore()],
    [
      SESSION_CONFIG,
      { secret: randomBytes(32).toString("base64url"), secure: false },
    ],
  ]);
  let builder = Test.createTestingModule({
    imports: [AppModule, ...extraImports],
    controllers: extraControllers,
  });
  for (const [token, value] of new Map([...defaults, ...overrides])) {
    builder = builder.overrideProvider(token as string).useValue(value);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  configureSession(app);
  beforeInit?.(app);
  await app.init();
  return app;
}
