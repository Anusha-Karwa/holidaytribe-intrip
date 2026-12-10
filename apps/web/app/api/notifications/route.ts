import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { notificationsLog } from '@ht/db';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route } from '@/lib/http';

export const GET = route(async (req) => {
  const claims = await requireAuth(req);
  const rows = await (
    await getDb()
  )
    .select()
    .from(notificationsLog)
    .where(eq(notificationsLog.profileId, claims.sub))
    .orderBy(desc(notificationsLog.createdAt))
    .limit(100);
  return json({ notifications: rows, unread: rows.filter((r) => !r.readAt).length });
});

/** Mark notifications read: { ids } or { all: true }. */
export const POST = route(async (req) => {
  const claims = await requireAuth(req);
  const body = await parseJson(
    req,
    z.object({ ids: z.array(z.guid()).optional(), all: z.boolean().optional() }),
  );
  const db = await getDb();
  const mine = and(eq(notificationsLog.profileId, claims.sub), isNull(notificationsLog.readAt));
  await db
    .update(notificationsLog)
    .set({ readAt: new Date() })
    .where(body.all || !body.ids?.length ? mine : and(mine, inArray(notificationsLog.id, body.ids)));
  return json({ ok: true });
});
