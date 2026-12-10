import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { getTripDetail } from '@/lib/services/trips';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const claims = await requireAuth(req);
  const db = await getDb();
  const { trip, member } = await requireTripMember(db, claims, id);
  return json({ ...(await getTripDetail(db, trip)), myRole: member?.role ?? 'staff' });
});
