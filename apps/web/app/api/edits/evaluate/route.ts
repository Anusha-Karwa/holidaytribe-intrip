import { editRequestSchema } from '@ht/shared';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route } from '@/lib/http';
import { evaluate } from '@/lib/services/edits';

export const POST = route(async (req) => {
  const claims = await requireAuth(req);
  const body = await parseJson(req, editRequestSchema);
  const db = await getDb();
  const { trip, member, staff } = await requireTripMember(db, claims, body.tripId);
  const { decision } = await evaluate(
    db,
    trip,
    { profileId: claims.sub, member, staff },
    body.bookingId,
    body.kind,
    body.payload,
  );
  return json({ decision });
});
