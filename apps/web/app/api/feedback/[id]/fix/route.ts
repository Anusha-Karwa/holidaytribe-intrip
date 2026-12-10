import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { badRequest, json, route, type Params } from '@/lib/http';
import { openFeedbackTicket } from '@/lib/services/feedback';
import { uuidSchema } from '@ht/shared';

/** "Yes, please help" after a low rating → SEV3 ticket linked to the feedback. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req, ['traveller']);
  const id = (await params).id;
  if (!uuidSchema.safeParse(id).success) throw badRequest('Bad id.');
  const ticket = await openFeedbackTicket(await getDb(), id, claims.sub);
  return json({ ticketId: ticket.id, severity: ticket.severity, status: ticket.status });
});
