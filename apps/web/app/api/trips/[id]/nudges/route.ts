import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { selectNudge } from '@/lib/services/nudges';

/** At most one feed card (referral, add-on or next-trip ideas) from the nudge rules. */
export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req);
  const db = await getDb();
  const { trip, staff } = await requireTripMember(db, claims, (await params).id);
  return json({ nudge: staff ? null : await selectNudge(db, trip, claims.sub) });
});
