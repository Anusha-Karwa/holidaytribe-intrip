import { z } from 'zod';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route } from '@/lib/http';
import { track } from '@/lib/services/analytics';

/** Client-side events the app may report (allow-list keeps analytics_events clean). */
const CLIENT_EVENTS = [
  'offline_pack_downloaded',
  'app_opened',
  'welcome_viewed',
  'onboarding_completed',
  'trip_home_viewed',
  'voucher_opened',
  'faq_answered_offline',
  'sos_opened',
  'story_shared',
] as const;
const schema = z.object({
  name: z.enum(CLIENT_EVENTS),
  tripId: z.guid().optional(),
  props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).default({}),
});

export const POST = route(async (req) => {
  const claims = await requireAuth(req);
  const body = await parseJson(req, schema);
  const db = await getDb();
  if (body.tripId) await requireTripMember(db, claims, body.tripId);
  await track(db, body.name, body.props, { profileId: claims.sub, tripId: body.tripId ?? null });
  return json({ ok: true });
});
