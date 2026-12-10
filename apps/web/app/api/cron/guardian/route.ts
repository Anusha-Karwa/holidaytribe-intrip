import { requireCron } from '@/lib/auth/cron';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { runGuardian } from '@/lib/services/guardian';

export const maxDuration = 60;

/** Avni Guardian sweep (every 5–15 min): flights within 48 h, driver check-ins, 18:00 rain check. */
const handler = route(async (req) => {
  requireCron(req);
  return json(await runGuardian(await getDb()));
});
export const GET = handler;
export const POST = handler;
