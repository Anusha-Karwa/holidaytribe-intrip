import { runMigrations } from '../src/migrate';
import { trips } from '../src/schema';
import { openDb } from './env';

const h = await openDb('migrate');
const done = await runMigrations(h);
console.log(`[db:migrate] ${h.driver}: ${done.length ? `applied ${done.join(', ')}` : 'up to date'}`);

// Hosted demo: seed a fresh, empty database once (never touches existing data).
if (process.argv.includes('--seed-if-empty') && process.env.DEMO_MODE === 'true') {
  const existing = await h.db.select({ id: trips.id }).from(trips).limit(1);
  if (existing.length === 0) {
    const { seedDemo, seedAnalytics } = await import('../src/seed');
    const r = await seedDemo(h);
    const a = await seedAnalytics(h);
    console.log(`[db:migrate] empty database seeded: ${r.trips} trips, ${a.trips} analytics trips.`);
  } else {
    console.log('[db:migrate] database already has data: seed skipped.');
  }
}
await h.close();
