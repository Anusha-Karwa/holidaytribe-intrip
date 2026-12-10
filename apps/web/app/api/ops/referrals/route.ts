import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { listReferrals } from '@/lib/services/referrals';

export const GET = route(async (req) => {
  await requireAuth(req, ['ops', 'admin']);
  return json({ referrals: await listReferrals(await getDb()) });
});
