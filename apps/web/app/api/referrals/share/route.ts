import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route } from '@/lib/http';
import { shareReferral } from '@/lib/services/referrals';
import { referralShareSchema } from '@ht/shared';

export const POST = route(async (req) => {
  const claims = await requireAuth(req, ['traveller']);
  const body = await parseJson(req, referralShareSchema);
  return json(await shareReferral(await getDb(), claims.sub, body.triggerMoment, body.tripId));
});
