import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, notFound, route, type Params } from '@/lib/http';
import { getTicketWithMessages } from '@/lib/services/tickets';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const claims = await requireAuth(req);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
  const db = await getDb();
  const data = await getTicketWithMessages(db, id);
  if (!data) throw notFound('Ticket not found.');
  await requireTripMember(db, claims, data.ticket.tripId);
  return json(data);
});
