import { z } from 'zod';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route, type Params } from '@/lib/http';
import { smsTraveller } from '@/lib/services/ops';

const schema = z.object({ body: z.string().trim().min(1).max(600) });

export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const staff = await requireAuth(req, ['ops', 'admin']);
  const { body } = await parseJson(req, schema);
  return json(await smsTraveller(await getDb(), (await params).id, staff, body));
});
