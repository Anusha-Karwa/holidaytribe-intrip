import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { editView, tripEdits } from '@/lib/services/editFlow';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const db = await getDb();
  const { trip } = await requireTripMember(db, await requireAuth(req), (await params).id);
  const rows = await tripEdits(db, trip.id);
  return json({ edits: await Promise.all(rows.map(async (e) => (await editView(db, e)).edit)) });
});
