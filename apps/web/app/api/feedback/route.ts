import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { forbidden, json, parseJson, route } from '@/lib/http';
import { submitFeedback } from '@/lib/services/feedback';
import { feedbackSchema } from '@ht/shared';

/** Per-service or trip feedback. Returns `recovery: true` when the app should offer "fix it now". */
export const POST = route(async (req) => {
  const claims = await requireAuth(req, ['traveller']);
  const body = await parseJson(req, feedbackSchema);
  const db = await getDb();
  const { trip, member } = await requireTripMember(db, claims, body.tripId);
  if (!member) throw forbidden('Only travellers on this trip can leave feedback.');
  const r = await submitFeedback(db, {
    trip,
    profileId: claims.sub,
    bookingId: body.bookingId ?? null,
    stage: body.stage,
    rating: body.rating,
    tags: body.tags,
    comment: body.comment ?? null,
    notReally: body.notReally,
    clientMessageId: body.clientMessageId ?? null,
  });
  return json({
    id: r.feedback.id,
    recovery: r.recovery,
    peak: r.peak,
    duplicate: r.duplicate,
  });
});
