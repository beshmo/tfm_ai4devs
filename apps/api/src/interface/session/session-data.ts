import "express-session";

declare module "express-session" {
  interface SessionData {
    /** The only own datum of a session (data model §3.10). */
    userId: string;
  }
}
