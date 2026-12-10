import { requireCron } from '@/lib/auth/cron';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { sweepSla } from '@/lib/services/ops';

/** SLA sweep: mark first-reply breaches and re-page SEV1/SEV2. Vercel Cron calls GET. */
const handler = route(async (req) => {
  requireCron(req);
  return json(await sweepSla(await getDb()));
});
export const GET = handler;
export const POST = handler;
