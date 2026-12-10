import { z } from 'zod';
import { DEMO_PRESETS } from '@ht/shared';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { env } from '@/lib/env';
import { json, notFound, parseJson, route } from '@/lib/http';
import { setDemoClock } from '@/lib/services/demoClock';
import { tripNow, tripTiming } from '@/lib/services/trips';

const schema = z.object({
  tripId: z.guid(),
  preset: z.enum(DEMO_PRESETS).optional(),
  at: z.iso.datetime().optional(),
  reset: z.boolean().optional(),
});

/** DEMO_MODE only: the app's Demo panel jumps the simulated clock for its trip. */
export const POST = route(async (req) => {
  if (!env().DEMO_MODE) throw notFound();
  const body = await parseJson(req, schema);
  const db = await getDb();
  const { trip } = await requireTripMember(db, await requireAuth(req), body.tripId);
  await setDemoClock(db, trip, body);
  return json(tripTiming(trip, await tripNow(db, trip.id)));
});
