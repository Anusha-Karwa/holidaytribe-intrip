import { editRequestSchema } from '@ht/shared';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { forbidden, json, parseJson, route } from '@/lib/http';
import { editView } from '@/lib/services/editFlow';
import { quote } from '@/lib/services/edits';

/** Quote a change (lead only). Self-serve → Price Card; agent-led → request sent to the trip expert. */
export const POST = route(async (req) => {
  const claims = await requireAuth(req);
  const body = await parseJson(req, editRequestSchema);
  const db = await getDb();
  const { trip, member, staff } = await requireTripMember(db, claims, body.tripId, 'lead');
  const q = await quote(
    db,
    trip,
    { profileId: claims.sub, member, staff },
    body.bookingId,
    body.kind,
    body.payload,
  );
  if (q.decision.mode === 'blocked') throw forbidden(q.decision.reasonText, q.decision.reasonCode);
  return json(
    { decision: q.decision, ticketId: q.ticketId ?? null, ...(await editView(db, q.edit)) },
    { status: 201 },
  );
});
