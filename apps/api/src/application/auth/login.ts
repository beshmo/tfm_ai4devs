import type { PasswordHasher } from "../../domain/user/password-hasher";
import type { UserRepository } from "../../domain/user/user-repository";
import type { Clock } from "../shared/clock";
import type { AuthEventLog } from "./auth-event-log";
import { InvalidCredentialsError, LoginRateLimitedError } from "./errors";
import { loginAttemptKey } from "./login-attempt-key";
import type { LoginAttemptLimiter } from "./login-attempt-limiter";
import type { SessionHandle } from "./session-handle";

export interface LoginCommand {
  username: string;
  password: string;
  /** Only for the event log: it takes no part in the attempt count. */
  clientAddress: string;
  session: SessionHandle;
}

export class Login {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly limiter: LoginAttemptLimiter,
    private readonly clock: Clock,
    private readonly events: AuthEventLog,
  ) {}

  async execute(command: LoginCommand): Promise<{ username: string }> {
    const { username, password, clientAddress, session } = command;
    const key = loginAttemptKey(username);
    const now = this.clock.now();

    const decision = this.limiter.check(key, now);
    if (decision.blocked) {
      if (decision.reason === "locked") {
        this.events.loginBlocked({
          username,
          clientAddress,
          at: now,
          retryAfterSeconds: decision.retryAfterSeconds,
        });
      }
      throw new LoginRateLimitedError(decision.retryAfterSeconds);
    }

    let user;
    let valid;
    try {
      user = await this.users.findByUsername(username);
      // Always verified, also for unknown users, so the timing does not reveal them.
      valid = await this.hasher.verify(password, user?.passwordHash ?? null);
    } catch (error) {
      this.limiter.release(key);
      throw error;
    }

    if (!user || !valid) {
      this.limiter.recordFailure(key, now);
      this.events.loginFailed({ username, clientAddress, at: now });
      throw new InvalidCredentialsError();
    }

    this.limiter.reset(key);
    await session.establish(user.id);
    return { username: user.username };
  }
}
