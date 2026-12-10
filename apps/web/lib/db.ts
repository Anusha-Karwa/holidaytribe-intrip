import { resolve } from 'node:path';
import { createDb, runMigrations, trips, type Db, type DbHandle } from '@ht/db';
import { env } from './env';

const g = globalThis as unknown as { __htDb?: Promise<DbHandle> };

async function open(): Promise<DbHandle> {
  const e = env();
  const handle = await createDb({
    url: e.DATABASE_URL,
    pgliteDir: e.PGLITE_DIR ?? resolve(process.cwd(), '../../.pglite'),
  });
  if (handle.driver === 'pglite') {
    // Zero-setup local dev: migrate and seed an empty PGlite DB automatically.
    await runMigrations(handle);
    const existing = await handle.db.select({ id: trips.id }).from(trips).limit(1);
    if (existing.length === 0) {
      const { seedDemo } = await import('@ht/db/seed');
      await seedDemo(handle);
      console.log('[db] PGlite was empty: seeded demo data.');
    }
  }
  return handle;
}

/** Process-wide DB handle (survives Next dev hot reloads). */
export function getDbHandle(): Promise<DbHandle> {
  g.__htDb ??= open().catch((err) => {
    g.__htDb = undefined;
    throw err;
  });
  return g.__htDb;
}

export async function getDb(): Promise<Db> {
  return (await getDbHandle()).db;
}
