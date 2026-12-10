import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { getTripHome } from '@/lib/services/home';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const db = await getDb();
  const claims = await requireAuth(req);
  const { trip, staff } = await requireTripMember(db, claims, id);
  return json(await getTripHome(db, trip, staff ? null : claims.sub));
});
