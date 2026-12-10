import { runMigrations } from '../src/migrate';
import { seedAnalytics } from '../src/seed';
import { openDb } from './env';

const h = await openDb('migrate');
await runMigrations(h);
const r = await seedAnalytics(h);
console.log(
  `[db:seed:analytics] ${h.driver}: ${r.trips} demo trips, ${r.tickets} tickets, ${r.feedback} feedback, ${r.events} events (labelled "Demo data").`,
);
await h.close();
