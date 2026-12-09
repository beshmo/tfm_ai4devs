import type { User } from "./user";

export interface UserRepository {
  /** Exact match, like the `UNIQUE` constraint on `username`. */
  findByUsername(username: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
}
