import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { listQueue, sweepSla } from '@/lib/services/ops';

/** Ops queue (polled every 2 s by the console). The poll also runs the SLA sweep (§10.5). */
export const GET = route(async (req) => {
  await requireAuth(req, ['ops', 'admin']);
  const db = await getDb();
  await sweepSla(db);
  return json({ tickets: await listQueue(db), serverTime: new Date().toISOString() });
});
