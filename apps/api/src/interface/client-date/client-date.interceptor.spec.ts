import type { CallHandler, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { CalendarDate } from "@diario/shared/kernel";
import { of } from "rxjs";
import { ClientDateInvalidException } from "./client-date-invalid.exception";
import { clientDateFactory } from "./client-date.decorator";
import { ClientDateInterceptor } from "./client-date.interceptor";
import { SkipClientDate } from "./skip-client-date.decorator";

class PlainController {
  handler(): void {}
  @SkipClientDate()
  skipped(): void {}
}

@SkipClientDate()
class SkippedController {
  handler(): void {}
}

interface FakeRequest {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  clientDate?: CalendarDate;
}

function contextFor(
  request: FakeRequest,
  controller: new () => object = PlainController,
  handlerName = "handler",
): ExecutionContext {
  return {
    getHandler: () =>
      (controller.prototype as Record<string, () => void>)[handlerName],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const next: CallHandler = { handle: () => of("handled") };

const requestWith = (
  header: string | string[] | undefined,
  method = "POST",
): FakeRequest => ({
  method,
  headers: header === undefined ? {} : { "x-client-date": header },
});

describe("ClientDateInterceptor", () => {
  let now = "2026-11-23T12:00:00.000Z";
  const interceptor = new ClientDateInterceptor(new Reflector(), {
    now: () => new Date(now),
  });
  beforeEach(() => {
    now = "2026-11-23T12:00:00.000Z";
  });

  const run = (request: FakeRequest) =>
    interceptor.intercept(contextFor(request), next);

  it.each(["POST", "PUT", "PATCH", "DELETE"])(
    "keeps the date of a %s in the request",
    (method) => {
      const request = requestWith("2026-11-23", method);

      run(request);

      expect(String(request.clientDate)).toBe("2026-11-23");
      expect(request.clientDate).toBeInstanceOf(CalendarDate);
    },
  );

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["malformed", "2026-2-3"],
    ["a timestamp", "2026-11-23T10:00:00Z"],
    ["repeated, joined by Node", "2026-11-23, 2026-11-23"],
    ["repeated, as a list", ["2026-11-23", "2026-11-23"]],
    ["a day that does not exist", "2026-02-30"],
  ])("rejects a header that is %s", (_case, header) => {
    const request = requestWith(header);

    expect(() => run(request)).toThrow(ClientDateInvalidException);
    expect(request.clientDate).toBeUndefined();
  });

  it("rejects without repeating the received value", () => {
    expect(() => run(requestWith("secret-value"))).toThrow(
      "X-Client-Date is missing or out of range",
    );
  });

  describe.each(["2026-11-23T23:59:59.000Z", "2026-11-23T00:00:00.000Z"])(
    "with the server at %s",
    (instant) => {
      beforeEach(() => {
        now = instant;
      });

      it.each(["2026-11-22", "2026-11-23", "2026-11-24"])(
        "accepts %s",
        (date) => {
          expect(() => run(requestWith(date))).not.toThrow();
        },
      );

      it.each(["2026-11-21", "2026-11-25"])("rejects %s", (date) => {
        expect(() => run(requestWith(date))).toThrow(
          ClientDateInvalidException,
        );
      });
    },
  );

  it.each([
    ["2027-01-01T00:00:00.000Z", "2026-12-31"],
    ["2026-12-31T23:59:59.000Z", "2027-01-01"],
    ["2026-03-01T00:00:00.000Z", "2026-02-28"],
    ["2026-11-30T12:00:00.000Z", "2026-12-01"],
  ])("accepts across boundaries: server %s, client %s", (instant, date) => {
    now = instant;

    expect(() => run(requestWith(date))).not.toThrow();
  });

  it.each(["GET", "HEAD", "OPTIONS"])("ignores the header on %s", (method) => {
    for (const header of [undefined, "garbage", "2026-11-23"]) {
      const request = requestWith(header, method);

      expect(() => run(request)).not.toThrow();
      expect(request.clientDate).toBeUndefined();
    }
  });

  it.each([
    ["a handler", PlainController, "skipped"],
    ["a controller", SkippedController, "handler"],
  ])("ignores %s marked @SkipClientDate()", (_case, controller, handler) => {
    const request = requestWith("garbage");

    expect(() =>
      interceptor.intercept(contextFor(request, controller, handler), next),
    ).not.toThrow();
    expect(request.clientDate).toBeUndefined();
  });
});

describe("clientDateFactory (@ClientDate())", () => {
  it("returns the date kept by the interceptor", () => {
    const clientDate = CalendarDate.fromIso("2026-11-23");
    const request = { ...requestWith("2026-11-23"), clientDate };

    expect(clientDateFactory(undefined, contextFor(request))).toBe(clientDate);
  });

  it("fails if the interceptor did not run, even with the header present", () => {
    expect(() =>
      clientDateFactory(undefined, contextFor(requestWith("2026-11-23"))),
    ).toThrow(/ClientDateInterceptor/);
  });
});
