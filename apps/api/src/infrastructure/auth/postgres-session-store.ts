import { OnModuleDestroy } from "@nestjs/common";
import connectPgSimple from "connect-pg-simple";
import session from "express-session";
import { Pool } from "pg";

const PGStore = connectPgSimple(session);

/**
 * `connect-pg-simple` over the existing `session` table (no migration, DM-8).
 * It owns its `Pool` and closes both the store and the pool on shutdown.
 * connect-pg-simple 10 ends only a pool it created itself, so ours is ended here.
 */
export class PostgresSessionStore extends PGStore implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor(connectionString: string) {
    const pool = new Pool({ connectionString });
    super({ pool, tableName: "session", createTableIfMissing: false });
    this.pool = pool;
  }

  override async close(): Promise<void> {
    // The types declare `close(): void`; version 10 returns a promise.
    await (super.close() as unknown as Promise<void> | undefined);
    await this.pool.end();
  }

  async onModuleDestroy(): Promise<void> {
    await this.close();
  }
}
