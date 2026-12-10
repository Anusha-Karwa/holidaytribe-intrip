import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { listTripTickets } from '@/lib/services/tickets';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const db = await getDb();
  await requireTripMember(db, await requireAuth(req), id);
  return json({ tickets: await listTripTickets(db, id) });
});
