import { z } from 'zod';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route, type Params } from '@/lib/http';
import { goodwillCredit } from '@/lib/services/ops';

const schema = z.object({
  amountPaise: z.number().int().positive().max(5_000_000),
  reason: z.string().trim().max(200).optional(),
});

export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const staff = await requireAuth(req, ['ops', 'admin']);
  const input = await parseJson(req, schema);
  return json(await goodwillCredit(await getDb(), (await params).id, staff, input));
});
