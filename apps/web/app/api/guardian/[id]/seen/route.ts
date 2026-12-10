import { eq } from 'drizzle-orm';
import { guardianEvents } from '@ht/db';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, notFound, route, type Params } from '@/lib/http';

export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const claims = await requireAuth(req);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
  const db = await getDb();
  const [ev] = await db.select().from(guardianEvents).where(eq(guardianEvents.id, id)).limit(1);
  if (!ev) throw notFound();
  await requireTripMember(db, claims, ev.tripId);
  if (!ev.seenAt)
    await db.update(guardianEvents).set({ seenAt: new Date() }).where(eq(guardianEvents.id, id));
  return json({ ok: true });
});
