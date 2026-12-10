import { requireCron } from '@/lib/auth/cron';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { runFeedbackScheduler } from '@/lib/services/feedback';

export const maxDuration = 60;

/** Feedback asks (hourly): max one per traveller per day, skipped during open tickets. */
const handler = route(async (req) => {
  requireCron(req);
  return json(await runFeedbackScheduler(await getDb()));
});
export const GET = handler;
export const POST = handler;
