import type { User } from "../../domain/user/user";
import type { UserRepository } from "../../domain/user/user-repository";
import { UnauthenticatedError } from "./errors";
import { GetCurrentUser } from "./get-current-user";

describe("GetCurrentUser", () => {
  const users: UserRepository = {
    findByUsername: async () => null,
    findById: async (id): Promise<User | null> =>
      id === "id-demo" ? { id, username: "demo", passwordHash: "hash" } : null,
  };

  it("returns the username of an existing user", async () => {
    await expect(
      new GetCurrentUser(users).execute({ userId: "id-demo" }),
    ).resolves.toEqual({ username: "demo" });
  });

  it("throws UnauthenticatedError when the user no longer exists", async () => {
    await expect(
      new GetCurrentUser(users).execute({ userId: "gone" }),
    ).rejects.toBeInstanceOf(UnauthenticatedError);
  });
});
