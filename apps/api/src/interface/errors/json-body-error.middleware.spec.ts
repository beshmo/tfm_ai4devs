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

  /** A decompression error as body-parser wraps it: status 400 and the zlib code. */
  const decompressionError = (code: string) =>
    Object.assign(parserError(400), { code });

  it.each([
    "Z_MEM_ERROR",
    "ZSTD_error_memory_allocation",
    "ERR__ERROR_ALLOC_CONTEXT_MODES",
  ])("passes a 400 caused by lack of memory (%s) on untouched", (code) => {
    const error = decompressionError(code);

    expect(passedOn(error)).toBe(error);
  });

  it.each([
    "Z_DATA_ERROR",
    "Z_BUF_ERROR",
    "ERR__ERROR_FORMAT_PADDING_2",
    "ZSTD_error_prefix_unknown",
  ])("replaces corrupt data (%s) with UnreadableBodyException", (code) => {
    expect(passedOn(decompressionError(code))).toBeInstanceOf(
      UnreadableBodyException,
    );
  });

  it.each(["charset.unsupported", "encoding.unsupported"])(
    "replaces a 415 of type %s with UnsupportedMediaTypeException",
    (type) => {
      const replaced = passedOn(parserError(415, type));

      expect(replaced).toBeInstanceOf(UnsupportedMediaTypeException);
      expect((replaced as Error).message).not.toContain("SECRETO");
    },
  );
});
