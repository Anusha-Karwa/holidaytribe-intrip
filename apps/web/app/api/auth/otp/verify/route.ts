import { otpVerifySchema } from '@ht/shared';
import { issueTokens } from '@/lib/auth/jwt';
import { verifyOtp } from '@/lib/auth/otp';
import { getDb } from '@/lib/db';
import { json, parseJson, route } from '@/lib/http';
import { claimsFor, findOrCreateTraveller, publicProfile } from '@/lib/services/profiles';

export const POST = route(async (req) => {
  const { phone, code } = await parseJson(req, otpVerifySchema);
  const db = await getDb();
  await verifyOtp(db, phone, code);
  const profile = await findOrCreateTraveller(db, phone);
  return json({ ...(await issueTokens(claimsFor(profile))), profile: publicProfile(profile) });
});
