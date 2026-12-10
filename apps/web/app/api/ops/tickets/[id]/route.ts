import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { getOpsTicket } from '@/lib/services/ops';
import { getTimeline } from '@/lib/services/timeline';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  await requireAuth(req, ['ops', 'admin']);
  const db = await getDb();
  const data = await getOpsTicket(db, (await params).id);
  return json({ ...data, timeline: await getTimeline(db, data.trip) });
});
