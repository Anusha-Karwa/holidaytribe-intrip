import { z } from 'zod';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route, type Params } from '@/lib/http';
import { replyTicket } from '@/lib/services/ops';

const schema = z.object({ body: z.string().trim().min(1).max(2000), viaSms: z.boolean().optional() });

export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const staff = await requireAuth(req, ['ops', 'admin']);
  const input = await parseJson(req, schema);
  return json(await replyTicket(await getDb(), (await params).id, staff, input));
});
