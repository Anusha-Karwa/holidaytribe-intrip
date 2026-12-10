import { otpRequestSchema } from '@ht/shared';
import { requestOtp } from '@/lib/auth/otp';
import { getDb } from '@/lib/db';
import { env } from '@/lib/env';
import { json, parseJson, route } from '@/lib/http';

export const POST = route(async (req) => {
  const { phone } = await parseJson(req, otpRequestSchema);
  const r = await requestOtp(await getDb(), phone);
  // The mock code hint is only ever shown in demo mode.
  return json({ sent: true, ...(r.mock && env().DEMO_MODE ? { demoHint: 'Use code 123456' } : {}) });
});
