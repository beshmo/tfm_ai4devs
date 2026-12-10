import { Controller, Get } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { UnauthenticatedError } from "../../application/auth/errors";
import { Public } from "./public.decorator";
import { SessionGuard } from "./session.guard";

class PlainController {
  handler(): void {}
  @Public()
  publicHandler(): void {}
}

@Public()
@Controller()
class PublicController {
  @Get()
  handler(): void {}
}

function contextFor(
  controller: new () => object,
  handlerName: string,
  request: object,
): ExecutionContext {
  return {
    getHandler: () =>
      (controller.prototype as Record<string, () => void>)[handlerName],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe("SessionGuard", () => {
  const guard = new SessionGuard(new Reflector());

  it("lets a handler marked @Public() through without looking at the session", () => {
    const throwing = {
      get session(): never {
        throw new Error("session must not be read");
      },
    };
    expect(
      guard.canActivate(contextFor(PlainController, "publicHandler", throwing)),
    ).toBe(true);
  });

  it("lets a handler of a controller marked @Public() through", () => {
    expect(guard.canActivate(contextFor(PublicController, "handler", {}))).toBe(
      true,
    );
  });

  it("lets an unmarked handler through when the session has a user id", () => {
    const req = { session: { userId: "id-demo" } };
    expect(guard.canActivate(contextFor(PlainController, "handler", req))).toBe(
      true,
    );
  });

  it.each([
    ["no session", {}],
    ["no user id", { session: {} }],
    ["an empty user id", { session: { userId: "" } }],
  ])(
    "throws UnauthenticatedError for an unmarked handler with %s",
    (_, req) => {
      expect(() =>
        guard.canActivate(contextFor(PlainController, "handler", req)),
      ).toThrow(UnauthenticatedError);
    },
  );
});
