import type { User } from "../../domain/user/user";
import type { UserRepository } from "../../domain/user/user-repository";
import type { PrismaService } from "./prisma.service";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByUsername(username: string): Promise<User | null> {
    const row = await this.prisma.appUser.findUnique({ where: { username } });
    return row && this.toDomain(row);
  }

  async findById(id: string): Promise<User | null> {
    // Prisma throws on a malformed UUID; no user can have such an id.
    if (!UUID.test(id)) return null;
    const row = await this.prisma.appUser.findUnique({ where: { id } });
    return row && this.toDomain(row);
  }

  private toDomain(row: {
    id: string;
    username: string;
    passwordHash: string;
  }): User {
    return {
      id: row.id,
      username: row.username,
      passwordHash: row.passwordHash,
    };
  }
}
