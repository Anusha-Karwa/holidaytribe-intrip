import { adapterModes, adapters } from '@/lib/adapters';
import { twilioSignatureValid } from '@/lib/auth/cron';
import { isStaff, requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { env } from '@/lib/env';
import { forbidden, json, route } from '@/lib/http';
import { handleInboundSms } from '@/lib/services/smsInbound';

/**
 * Inbound SMS webhook (Twilio posts form data; replies with empty TwiML because we send our own ack).
 * With mock SMS it is open only in DEMO_MODE or to ops (the console's "Simulate inbound SMS").
 */
export const POST = route(async (req) => {
  const twilio = adapterModes().sms === 'twilio';
  if (twilio) {
    const form = await req.clone().formData();
    const params: Record<string, string> = {};
    form.forEach((v, k) => (params[k] = String(v)));
    const url = `${env().PUBLIC_WEB_URL.replace(/\/$/, '')}/api/sms/inbound`;
    if (!twilioSignatureValid(env().TWILIO_AUTH_TOKEN!, url, params, req.headers.get('x-twilio-signature'))) {
      throw forbidden('Bad signature.');
    }
  } else if (!env().DEMO_MODE) {
    if (!isStaff(await requireAuth(req))) throw forbidden();
  }
  const sms = await adapters().sms.parseInbound(req);
  const result = await handleInboundSms(await getDb(), sms);
  if (twilio) {
    return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', {
      headers: { 'content-type': 'text/xml' },
    });
  }
  return json(result);
});
