import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { feedbackPrompts } from '@/lib/services/feedback';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req);
  const db = await getDb();
  const { trip, staff } = await requireTripMember(db, claims, (await params).id);
  return json({ prompts: staff ? [] : await feedbackPrompts(db, trip.id, claims.sub) });
});
