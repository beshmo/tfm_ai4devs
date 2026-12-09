import { Logger, Module } from "@nestjs/common";
import { GetCurrentUser } from "../../application/auth/get-current-user";
import { LoginAttemptLimiter } from "../../application/auth/login-attempt-limiter";
import type { LoginAttemptStore } from "../../application/auth/login-attempt-store";
import type { AuthEventLog } from "../../application/auth/auth-event-log";
import { Login } from "../../application/auth/login";
import { Logout } from "../../application/auth/logout";
import type { Clock } from "../../application/shared/clock";
import type { PasswordHasher } from "../../domain/user/password-hasher";
import type { UserRepository } from "../../domain/user/user-repository";
import { Argon2PasswordHasher } from "../../infrastructure/auth/argon2-password-hasher";
import { InMemoryLoginAttemptStore } from "../../infrastructure/auth/in-memory-login-attempt-store";
import { LoggerAuthEventLog } from "../../infrastructure/auth/logger-auth-event-log";
import { PostgresSessionStore } from "../../infrastructure/auth/postgres-session-store";
import { SystemClock } from "../../infrastructure/auth/system-clock";
import { PrismaUserRepository } from "../../infrastructure/persistence/prisma-user.repository";
import { PrismaService } from "../../infrastructure/persistence/prisma.service";
import { readSessionConfig } from "../session/session-config";
import { AuthController } from "./auth.controller";
import {
  AUTH_EVENT_LOG,
  CLOCK,
  LOGIN_ATTEMPT_STORE,
  PASSWORD_HASHER,
  SESSION_CONFIG,
  SESSION_STORE,
  USER_REPOSITORY,
} from "./auth.tokens";

/** Wires ports to adapters; the use cases have no Nest decorators (architecture §5.1). */
@Module({
  controllers: [AuthController],
  providers: [
    { provide: PrismaService, useFactory: () => new PrismaService() },
    {
      provide: USER_REPOSITORY,
      useFactory: (prisma: PrismaService) => new PrismaUserRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: PASSWORD_HASHER,
      // Async factory: Nest waits for it, so a failed `init()` aborts startup.
      useFactory: async () => {
        const hasher = new Argon2PasswordHasher();
        await hasher.init();
        return hasher;
      },
    },
    { provide: CLOCK, useFactory: () => new SystemClock() },
    {
      provide: LOGIN_ATTEMPT_STORE,
      useFactory: () => new InMemoryLoginAttemptStore(),
    },
    {
      provide: AUTH_EVENT_LOG,
      useFactory: () => new LoggerAuthEventLog(new Logger("Auth")),
    },
    {
      provide: SESSION_CONFIG,
      useFactory: () => readSessionConfig(process.env),
    },
    {
      provide: SESSION_STORE,
      useFactory: () => {
        const url = process.env.DATABASE_URL;
        if (!url) throw new Error("DATABASE_URL must be set");
        return new PostgresSessionStore(url);
      },
    },
    {
      provide: LoginAttemptLimiter,
      useFactory: (store: LoginAttemptStore) => new LoginAttemptLimiter(store),
      inject: [LOGIN_ATTEMPT_STORE],
    },
    {
      provide: Login,
      useFactory: (
        users: UserRepository,
        hasher: PasswordHasher,
        limiter: LoginAttemptLimiter,
        clock: Clock,
        events: AuthEventLog,
      ) => new Login(users, hasher, limiter, clock, events),
      inject: [
        USER_REPOSITORY,
        PASSWORD_HASHER,
        LoginAttemptLimiter,
        CLOCK,
        AUTH_EVENT_LOG,
      ],
    },
    { provide: Logout, useFactory: () => new Logout() },
    {
      provide: GetCurrentUser,
      useFactory: (users: UserRepository) => new GetCurrentUser(users),
      inject: [USER_REPOSITORY],
    },
  ],
})
export class AuthModule {}
