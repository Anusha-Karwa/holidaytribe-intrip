import { runMigrations } from '../src/migrate';
import { openDb } from './env';

const h = await openDb('migrate');
const done = await runMigrations(h);
console.log(`[db:migrate] ${h.driver}: ${done.length ? `applied ${done.join(', ')}` : 'up to date'}`);
await h.close();
