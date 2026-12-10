import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { runFeedbackSchedulerForTrip } from '@/lib/services/feedback';

/** Ops / demo: run the feedback scheduler for one trip now (respects all the ask rules). */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req, ['ops', 'admin']);
  const db = await getDb();
  const { trip } = await requireTripMember(db, claims, (await params).id);
  const asked = await runFeedbackSchedulerForTrip(db, trip);
  return json({ asked: asked.map((n) => ({ id: n.id, profileId: n.profileId, payload: n.payload })) });
});
