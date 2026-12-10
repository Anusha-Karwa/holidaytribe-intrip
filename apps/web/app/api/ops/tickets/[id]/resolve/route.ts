import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { resolveTicket } from '@/lib/services/ops';

export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const staff = await requireAuth(req, ['ops', 'admin']);
  const body = (await req.json().catch(() => ({}))) as { note?: string };
  return json({
    ticket: await resolveTicket(
      await getDb(),
      (await params).id,
      staff,
      typeof body.note === 'string' ? body.note.slice(0, 500) : undefined,
    ),
  });
});
