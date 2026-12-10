import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { createDb } from '../src/client';

export const REPO_ROOT = resolve(import.meta.dirname, '../../..');
// Scripts share the web app's env file (single source of DB config).
for (const f of ['apps/web/.env.local', 'apps/web/.env']) {
  const p = resolve(REPO_ROOT, f);
  if (existsSync(p)) config({ path: p, quiet: true });
}

/** Migrations prefer the direct (unpooled) Neon URL; seeding can use either. */
export function openDb(kind: 'migrate' | 'app') {
  const url =
    kind === 'migrate'
      ? process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
      : process.env.DATABASE_URL;
  const pgliteDir = process.env.PGLITE_DIR || resolve(REPO_ROOT, '.pglite');
  return createDb({ url: url || undefined, pgliteDir });
}
