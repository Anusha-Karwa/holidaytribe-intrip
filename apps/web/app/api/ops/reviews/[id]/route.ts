import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { badRequest, json, route, type Params } from '@/lib/http';
import { reviewCard, SEGMENTS, type Segment } from '@/lib/services/reviews';
import { uuidSchema } from '@ht/shared';

/** Review card preview; `?segment=kids|couples|elders` for "Travellers like you". */
export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  await requireAuth(req, ['ops', 'admin']);
  const id = (await params).id;
  if (!uuidSchema.safeParse(id).success) throw badRequest('Bad id.');
  const seg = new URL(req.url).searchParams.get('segment') ?? 'all';
  const segment: Segment = (SEGMENTS as readonly string[]).includes(seg) ? (seg as Segment) : 'all';
  return json(await reviewCard(await getDb(), id, segment));
});
