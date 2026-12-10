import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { escalateTicket } from '@/lib/services/ops';

export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const staff = await requireAuth(req, ['ops', 'admin']);

  return json({ ticket: await escalateTicket(await getDb(), (await params).id, staff) });
});
