import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { getKit } from '@/lib/services/pack';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const db = await getDb();
  const { trip } = await requireTripMember(db, await requireAuth(req), id);
  return json({ kit: await getKit(db, trip) });
});
