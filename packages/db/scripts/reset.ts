import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { REPO_ROOT } from './env';

if (process.env.DATABASE_URL) {
  console.error(
    '[db:reset] Refusing: only resets the local PGlite DB. For Neon, reset the branch in the Neon console.',
  );
  process.exit(1);
}
const dir = process.env.PGLITE_DIR || resolve(REPO_ROOT, '.pglite');
rmSync(dir, { recursive: true, force: true });
console.log(`[db:reset] removed ${dir}. Run pnpm db:seed.`);
