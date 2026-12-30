import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import {
  LoginRequestSchema,
  type LoginRequest,
  type User,
} from "@diario/shared/contracts";
import type { Request, Response } from "express";
import { GetCurrentUser } from "../../application/auth/get-current-user";
import { UnauthenticatedError } from "../../application/auth/errors";
import { Login } from "../../application/auth/login";
import { Logout } from "../../application/auth/logout";
import { SkipClientDate } from "../client-date/skip-client-date.decorator";
import {
  SESSION_COOKIE_NAME,
  SESSION_COOKIE_PATH,
} from "../session/configure-session";
import { CurrentUserId } from "../session/current-user-id.decorator";
import { Public } from "../session/public.decorator";
import type { SessionConfig } from "../session/session-config";
import "../session/session-data";
import { SESSION_CONFIG } from "./auth.tokens";
import { ExpressSessionHandle } from "./express-session-handle";
import { ZodValidationPipe } from "../validation/zod-validation.pipe";

@SkipClientDate()
@Controller("auth")
export class AuthController {
  constructor(
    private readonly loginUseCase: Login,
    private readonly logoutUseCase: Logout,
    private readonly getCurrentUser: GetCurrentUser,
    @Inject(SESSION_CONFIG) private readonly sessionConfig: SessionConfig,
  ) {}

  @Public()
  @Post("login")
  @HttpCode(200)
  login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Req() req: Request,
  ): Promise<User> {
    return this.loginUseCase.execute({
      username: body.username,
      password: body.password,
      clientAddress: req.ip ?? "unknown",
      session: new ExpressSessionHandle(req),
    });
  }

  @Post("logout")
  @HttpCode(204)
  async logout(
    @CurrentUserId() _userId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.logoutUseCase.execute({
      session: new ExpressSessionHandle(req),
    });
    // Same attributes as the cookie that was set, or the browser keeps it.
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "strict",
      path: SESSION_COOKIE_PATH,
      secure: this.sessionConfig.secure,
    });
  }

  @Get("me")
  async me(
    @CurrentUserId() userId: string,
    @Req() req: Request,
  ): Promise<User> {
    try {
      return await this.getCurrentUser.execute({ userId });
    } catch (error) {
      if (error instanceof UnauthenticatedError) {
        await new ExpressSessionHandle(req).destroy();
      }
      throw error;
    }
  }
}
