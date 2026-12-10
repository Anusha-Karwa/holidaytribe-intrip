import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { badRequest, json, route, type Params } from '@/lib/http';
import { markReferralBooked } from '@/lib/services/referrals';
import { uuidSchema } from '@ht/shared';

/** Friend's first trip booked → ₹1,500 credit + push to the referrer. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  await requireAuth(req, ['ops', 'admin']);
  const id = (await params).id;
  if (!uuidSchema.safeParse(id).success) throw badRequest('Bad id.');
  return json({ referral: await markReferralBooked(await getDb(), id) });
});
