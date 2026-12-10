import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { profiles } from '@ht/db';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route } from '@/lib/http';
import { tripNow, tripTiming } from '@/lib/services/trips';

const schema = z.object({
  tripId: z.guid(),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
});

/**
 * App heartbeat (BUILD_SPEC §10/§16). Always records lastSeenAt.
 * Location is stored ONLY with consent AND only while the trip is in progress (DPDP).
 */
export const POST = route(async (req) => {
  const claims = await requireAuth(req);
  const body = await parseJson(req, schema);
  const db = await getDb();
  const { trip } = await requireTripMember(db, claims, body.tripId);
  const [p] = await db
    .select({ consent: profiles.locationConsent })
    .from(profiles)
    .where(eq(profiles.id, claims.sub))
    .limit(1);
  const inTrip = tripTiming(trip, await tripNow(db, trip.id)).phase === 'in_trip';
  const storeLocation = !!p?.consent && inTrip && body.lat != null && body.lng != null;
  await db
    .update(profiles)
    .set({ lastSeenAt: new Date(), ...(storeLocation ? { lastLat: body.lat, lastLng: body.lng } : {}) })
    .where(eq(profiles.id, claims.sub));
  return json({ ok: true, locationStored: storeLocation });
});
