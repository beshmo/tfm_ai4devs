import { HttpException, UnsupportedMediaTypeException } from "@nestjs/common";
import type { Request, Response } from "express";
import {
  InvalidJsonBodyException,
  replaceJsonBodyError,
  UnreadableBodyException,
} from "./json-body-error.middleware";

/** An error shaped like the body parser ones. */
const parserError = (status?: number, type?: string) =>
  Object.assign(new Error("received SECRETO"), { status, type });

function passedOn(error: unknown): unknown {
  const next = jest.fn();
  replaceJsonBodyError(error, {} as Request, {} as Response, next);
  expect(next).toHaveBeenCalledTimes(1);
  return next.mock.calls[0][0];
}

describe("replaceJsonBodyError", () => {
  it.each<[string, unknown]>([
    ["an HttpException", new UnsupportedMediaTypeException("Own message")],
    ["an HttpException with status 400", new HttpException("Own", 400)],
    ["a 413 error", parserError(413, "entity.too.large")],
    ["a 5xx error", parserError(500, "stream.not.readable")],
    ["an error without status", new Error("unexpected")],
  ])("passes %s on untouched", (_case, error) => {
    expect(passedOn(error)).toBe(error);
  });

  it("replaces a parse error with InvalidJsonBodyException", () => {
    expect(passedOn(parserError(400, "entity.parse.failed"))).toBeInstanceOf(
      InvalidJsonBodyException,
    );
  });

  it.each([undefined, "request.size.invalid", "request.aborted"])(
    "replaces a 400 of type %s with UnreadableBodyException",
    (type) => {
      const replaced = passedOn(parserError(400, type));

      expect(replaced).toBeInstanceOf(UnreadableBodyException);
      expect((replaced as Error).message).toBe(
        "Request body could not be read",
      );
    },
  );

  it.each(["charset.unsupported", "encoding.unsupported"])(
    "replaces a 415 of type %s with UnsupportedMediaTypeException",
    (type) => {
      const replaced = passedOn(parserError(415, type));

      expect(replaced).toBeInstanceOf(UnsupportedMediaTypeException);
      expect((replaced as Error).message).not.toContain("SECRETO");
    },
  );
});
