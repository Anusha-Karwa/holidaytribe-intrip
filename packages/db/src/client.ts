/**
 * Client factory: Neon (when DATABASE_URL is set) or PGlite with pgvector (local fallback, no setup).
 * Both are exposed as the same Drizzle PgDatabase type, so app code never branches on the driver.
 */
import { mkdirSync } from 'node:fs';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

export type Schema = typeof schema;
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

export interface DbHandle {
  db: Db;
  driver: 'neon' | 'pglite';
  /** Run raw SQL (multiple statements allowed). */
  exec(sqlText: string): Promise<void>;
  close(): Promise<void>;
}

export interface CreateDbOptions {
  /** Postgres URL. Empty/undefined → PGlite. */
  url?: string;
  /** PGlite data dir, or "memory://" for an in-memory DB (tests). Default `<cwd>/.pglite`. */
  pgliteDir?: string;
}

export async function createDb(opts: CreateDbOptions = {}): Promise<DbHandle> {
  if (opts.url) {
    const { Pool, neonConfig } = await import('@neondatabase/serverless');
    const { drizzle } = await import('drizzle-orm/neon-serverless');
    if (typeof WebSocket !== 'undefined') neonConfig.webSocketConstructor = WebSocket;
    const pool = new Pool({ connectionString: opts.url });
    const db = drizzle({ client: pool, schema, casing: 'snake_case' }) as unknown as Db;
    return {
      db,
      driver: 'neon',
      exec: async (s) => {
        await pool.query(s);
      },
      close: () => pool.end(),
    };
  }

  const { PGlite } = await import('@electric-sql/pglite');
  const { vector } = await import('@electric-sql/pglite-pgvector');
  const { drizzle } = await import('drizzle-orm/pglite');
  const dir = opts.pgliteDir ?? `${process.cwd()}/.pglite`;
  if (!dir.startsWith('memory://')) mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir, { extensions: { vector } });
  await client.waitReady;
  const db = drizzle({ client, schema, casing: 'snake_case' }) as unknown as Db;
  return {
    db,
    driver: 'pglite',
    exec: async (s) => {
      await client.exec(s);
    },
    close: () => client.close(),
  };
}
