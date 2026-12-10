import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { listMessages } from '@/lib/ai/agent';
import { getDb } from '@/lib/db';
import { badRequest, json, route, type Params } from '@/lib/http';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const db = await getDb();
  await requireTripMember(db, await requireAuth(req), id);
  const raw = new URL(req.url).searchParams.get('since');
  const since = raw ? new Date(raw) : undefined;
  if (since && Number.isNaN(since.getTime())) throw badRequest('Invalid since.');
  return json({ messages: await listMessages(db, id, since) });
});
