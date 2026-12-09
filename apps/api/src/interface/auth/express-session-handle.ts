import type { Request } from "express";
import type { SessionHandle } from "../../application/auth/session-handle";
import "../session/session-data";

/** Adapts `req.session` of express-session to the `SessionHandle` port. */
export class ExpressSessionHandle implements SessionHandle {
  constructor(private readonly req: Request) {}

  establish(userId: string): Promise<void> {
    const { req } = this;
    return new Promise((resolve, reject) => {
      // A new identifier on every login: an identifier from before it is never authenticated.
      req.session.regenerate((regenerateError) => {
        if (regenerateError) return reject(regenerateError);
        req.session.userId = userId;
        req.session.save((saveError) =>
          saveError ? reject(saveError) : resolve(),
        );
      });
    });
  }

  destroy(): Promise<void> {
    const { req } = this;
    return new Promise((resolve, reject) => {
      req.session.destroy((error) => (error ? reject(error) : resolve()));
    });
  }
}
