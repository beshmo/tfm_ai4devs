import {
  UserSchema,
  type LoginRequest,
  type User,
} from "@diario/shared/contracts";
import type { ApiClient, RequestOptions } from "./client";

/** A 200 that does not match the contract is a failure, not a session. */
export async function login(
  client: ApiClient,
  credentials: LoginRequest,
): Promise<User> {
  return UserSchema.parse(
    await client.request("/auth/login", { method: "POST", body: credentials }),
  );
}

export function logout(
  client: ApiClient,
  { signal }: Pick<RequestOptions, "signal"> = {},
): Promise<void> {
  return client.request("/auth/logout", { method: "POST", signal });
}

export async function fetchCurrentUser(
  client: ApiClient,
  { signal }: Pick<RequestOptions, "signal"> = {},
): Promise<User> {
  return UserSchema.parse(await client.request("/auth/me", { signal }));
}
