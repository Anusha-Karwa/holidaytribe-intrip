import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { badRequest, json, route, type Params } from '@/lib/http';
import { actNudge } from '@/lib/services/nudges';
import { uuidSchema } from '@ht/shared';

export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req);
  const id = (await params).id;
  if (!uuidSchema.safeParse(id).success) throw badRequest('Bad id.');
  return json(await actNudge(await getDb(), id, claims.sub));
});
