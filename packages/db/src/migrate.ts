import { sql } from 'drizzle-orm';
import type { DbHandle } from './client';
import { MIGRATIONS } from './migrations.generated';

/**
 * Applies the drizzle-kit generated SQL migrations (embedded at build time, see scripts/bundle-migrations.ts)
 * in order, tracking them in `__ht_migrations`. One code path for PGlite and Neon.
 */
export async function runMigrations(handle: DbHandle, migrations = MIGRATIONS): Promise<string[]> {
  await handle.exec(
    `CREATE TABLE IF NOT EXISTS __ht_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());`,
  );
  const rows = await handle.db.execute(sql`SELECT name FROM __ht_migrations`);
  const applied = new Set(extractRows<{ name: string }>(rows).map((r) => r.name));
  const done: string[] = [];
  for (const m of migrations) {
    if (applied.has(m.name)) continue;
    const body = m.sql.replaceAll('--> statement-breakpoint', '');
    await handle.exec(
      `BEGIN;\n${body}\nINSERT INTO __ht_migrations(name) VALUES ('${m.name.replace(/'/g, "''")}');\nCOMMIT;`,
    );
    done.push(m.name);
  }
  return done;
}

/** PGlite and neon-serverless both return {rows}; normalise defensively. */
export function extractRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === 'object' && 'rows' in result) return (result as { rows: T[] }).rows;
  return [];
}
