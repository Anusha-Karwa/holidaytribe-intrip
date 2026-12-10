import { z } from 'zod';
import { requireAuth } from '@/lib/auth/session';
import { getDbHandle } from '@/lib/db';
import { env } from '@/lib/env';
import { json, notFound, parseJson, route } from '@/lib/http';

const schema = z.object({ analytics: z.boolean().default(true) });

/**
 * DEMO_MODE only: wipe and re-seed the demo data (same as `pnpm db:seed` (+ `db:seed:analytics`)),
 * so the §19 script can be run again without a terminal — also on Neon. Logins stay valid (fixed ids).
 */
export const POST = route(async (req) => {
  if (!env().DEMO_MODE) throw notFound();
  await requireAuth(req, ['ops', 'admin']);
  const body = await parseJson(req, schema);
  const h = await getDbHandle();
  const { seedDemo, seedAnalytics } = await import('@ht/db/seed');
  const seeded = await seedDemo(h);
  const analytics = body.analytics ? await seedAnalytics(h, { now: new Date() }) : null;
  return json({ ok: true, trips: seeded.trips, analyticsTrips: analytics?.trips ?? 0 });
});
