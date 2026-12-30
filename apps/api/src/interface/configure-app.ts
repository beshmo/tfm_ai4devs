import { INestApplication } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { AllExceptionsFilter } from "./errors/all-exceptions.filter";
import { replaceJsonBodyError } from "./errors/json-body-error.middleware";
import { requireJsonContentType } from "./json-content-type.middleware";

export const MAX_BODY_SIZE = "100kb";

/** Applies the HTTP configuration shared by `main.ts` and the contract tests. */
export function configureApp(app: INestApplication): void {
  const express = app as NestExpressApplication;
  express.setGlobalPrefix("api");
  express.use(requireJsonContentType);
  express.useBodyParser("json", { limit: MAX_BODY_SIZE });
  express.use(replaceJsonBodyError);
  express.useGlobalFilters(new AllExceptionsFilter());
}
