import { resolve } from 'node:path';
import { runMigrations } from '../src/migrate';
import { seedDemo } from '../src/seed';
import { REPO_ROOT, openDb } from './env';

const h = await openDb('migrate');
await runMigrations(h);
const r = await seedDemo(h, { voucherDir: resolve(REPO_ROOT, 'apps/web/public/seed-vouchers') });
console.log(
  `[db:seed] ${h.driver}: ${r.trips} trips, ${r.bookings} bookings, ${r.kbChunks} kb chunks. Bali starts ${r.baliStart}, Thailand ${r.thaiStart}.`,
);
await h.close();
