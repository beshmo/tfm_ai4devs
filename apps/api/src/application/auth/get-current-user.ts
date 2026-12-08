import type { UserRepository } from "../../domain/user/user-repository";
import { UnauthenticatedError } from "./errors";

export class GetCurrentUser {
  constructor(private readonly users: UserRepository) {}

  async execute(query: { userId: string }): Promise<{ username: string }> {
    const user = await this.users.findById(query.userId);
    if (!user) throw new UnauthenticatedError();
    return { username: user.username };
  }
}
