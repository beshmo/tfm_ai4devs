import { z } from "zod";

// Mirrors `LoginRequest` and `User` of docs/api/openapi.yaml.
// Follow-up: move these schemas to `packages/shared` once the web app needs them
// (see openspec/changes/add-session-login-logout/design.md, decision 7).

// No control characters (\p{Cc}, includes NUL) or lone surrogates (\p{Cs}): PostgreSQL
// rejects NUL in text and a malformed UTF-16 string cannot be stored or logged safely.
const NO_CONTROL_OR_SURROGATE = /^[^\p{Cc}\p{Cs}]*$/u;
const USERNAME_MESSAGE = "Must not contain control characters";
const usernameField = z
  .string()
  .min(1)
  .max(60)
  .regex(NO_CONTROL_OR_SURROGATE, USERNAME_MESSAGE);

export const LoginRequestSchema = z.strictObject({
  username: usernameField,
  // Any character is a valid password except NUL, which only needs to be kept out of
  // the Argon2 call; a passphrase may legitimately hold other control characters.
  password: z
    .string()
    .min(1)
    .max(256)
    .refine((value) => !value.includes("\0"), "Must not contain NUL"),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UserSchema = z.strictObject({
  username: usernameField,
});
export type User = z.infer<typeof UserSchema>;
