import { requireCron } from '@/lib/auth/cron';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { recomputeAll } from '@/lib/services/feedback';

export const maxDuration = 60;

/** Nightly: recompute every supplier's Bayesian score (recency weights change over time). */
const handler = route(async (req) => {
  requireCron(req);
  return json(await recomputeAll(await getDb()));
});
export const GET = handler;
export const POST = handler;
