import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { tickets } from '@ht/db';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, notFound, parseJson, route, type Params } from '@/lib/http';
import { addTravellerMessage } from '@/lib/services/tickets';

const schema = z.object({
  body: z.string().trim().min(1).max(2000),
  clientMessageId: z.string().min(8).max(64).optional(),
});

export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const claims = await requireAuth(req);
  const body = await parseJson(req, schema);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
  const db = await getDb();
  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, id)).limit(1);
  if (!ticket) throw notFound('Ticket not found.');
  const { trip } = await requireTripMember(db, claims, ticket.tripId);
  const r = await addTravellerMessage(db, ticket, trip, {
    profileId: claims.sub,
    body: body.body,
    clientMessageId: body.clientMessageId,
  });
  return json(r, { status: r.duplicate ? 200 : 201 });
});
