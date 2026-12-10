import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { listTripsForProfile } from '@/lib/services/trips';

export const GET = route(async (req) => {
  const claims = await requireAuth(req);
  return json({ trips: await listTripsForProfile(await getDb(), claims.sub) });
});
