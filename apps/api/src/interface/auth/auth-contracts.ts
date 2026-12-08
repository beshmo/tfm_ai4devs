import { z } from "zod";

// Mirrors `LoginRequest` and `User` of docs/api/openapi.yaml.
// Follow-up: move these schemas to `packages/shared` once the web app needs them
// (see openspec/changes/add-session-login-logout/design.md, decision 7).

export const LoginRequestSchema = z.strictObject({
  username: z.string().min(1).max(60),
  password: z.string().min(1).max(256),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UserSchema = z.strictObject({
  username: z.string().min(1).max(60),
});
export type User = z.infer<typeof UserSchema>;
