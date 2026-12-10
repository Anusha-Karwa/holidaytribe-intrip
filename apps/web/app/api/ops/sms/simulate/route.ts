import { z } from 'zod';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route } from '@/lib/http';
import { handleInboundSms } from '@/lib/services/smsInbound';

const schema = z.object({ from: z.string().trim().min(5).max(20), body: z.string().trim().min(1).max(640) });

/** Ops Console: simulate an inbound SMS (same path as the webhook). */
export const POST = route(async (req) => {
  await requireAuth(req, ['ops', 'admin']);
  const sms = await parseJson(req, schema);
  return json(await handleInboundSms(await getDb(), sms));
});
