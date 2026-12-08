import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { configureApp } from "./interface/configure-app";
import { configureSession } from "./interface/session/configure-session";
import { readSessionConfig } from "./interface/session/session-config";

async function bootstrap(): Promise<void> {
  // Fail before anything starts if the session settings are unusable.
  readSessionConfig(process.env);
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  // Required after configureApp: without it `req.session` does not exist and the
  // auth routes would fail with a 500.
  configureSession(app);
  await app.listen(process.env.PORT ?? 3000);
}

bootstrap().catch((error: unknown) => {
  // The message names the offending variable and never its value.
  console.error(
    `startup failed: ${error instanceof Error ? error.message : "unknown error"}`,
  );
  process.exit(1);
});
