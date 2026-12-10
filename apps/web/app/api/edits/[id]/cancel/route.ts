import { eq } from 'drizzle-orm';
import { edits } from '@ht/db';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { HttpError, json, route, type Params } from '@/lib/http';
import { track } from '@/lib/services/analytics';
import { editAccess } from '@/lib/services/editAccess';

/** "Keep my plan": drop an unpaid quote. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req);
  const db = await getDb();
  const { edit } = await editAccess(db, claims, (await params).id, 'lead');
  if (!['draft', 'quoted', 'awaiting_payment', 'expired'].includes(edit.status)) {
    throw new HttpError(409, 'edit_not_cancellable', 'This change is already being processed.');
  }
  await db
    .update(edits)
    .set({ status: 'rejected', reason: 'kept_plan', updatedAt: new Date() })
    .where(eq(edits.id, edit.id));
  await track(db, 'edit_abandoned', { kind: edit.kind }, { profileId: claims.sub, tripId: edit.tripId });
  return json({ ok: true });
});
