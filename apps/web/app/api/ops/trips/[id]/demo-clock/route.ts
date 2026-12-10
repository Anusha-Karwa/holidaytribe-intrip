import { z } from 'zod';
import { DEMO_PRESETS } from '@ht/shared';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { env } from '@/lib/env';
import { forbidden, json, parseJson, route, type Params } from '@/lib/http';
import { setDemoClock } from '@/lib/services/demoClock';
import { tripNow, tripTiming } from '@/lib/services/trips';

const schema = z
  .object({
    preset: z.enum(DEMO_PRESETS).optional(),
    at: z.iso.datetime().optional(),
    reset: z.boolean().optional(),
  })
  .refine((b) => b.preset || b.at || b.reset, 'Give a preset, a time, or reset.');

/** Ops: move the trip's simulated clock (DEMO_MODE only). */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req, ['ops', 'admin']);
  if (!env().DEMO_MODE) throw forbidden('The demo clock only works in DEMO_MODE.', 'demo_only');
  const db = await getDb();
  const { trip } = await requireTripMember(db, claims, (await params).id);
  await setDemoClock(db, trip, await parseJson(req, schema));
  const now = await tripNow(db, trip.id);
  return json(tripTiming(trip, now));
});
