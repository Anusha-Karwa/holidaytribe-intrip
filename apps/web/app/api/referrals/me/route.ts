import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { referralMe } from '@/lib/services/referrals';

export const GET = route(async (req) => {
  const claims = await requireAuth(req, ['traveller']);
  return json(await referralMe(await getDb(), claims.sub));
});
