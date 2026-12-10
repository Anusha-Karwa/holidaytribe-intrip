import { smsLog, type Db } from '@ht/db';
import type { SmsAdapter } from './types';

/**
 * Twilio SMS over the REST API (no SDK). Every outbound message is also written to `sms_log`
 * so the Ops Console shows one history whichever adapter is active.
 */
export function twilioSms(
  getDb: () => Promise<Db>,
  cfg: { accountSid: string; authToken: string; from: string },
): SmsAdapter {
  const auth = Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString('base64');
  return {
    async send(to, body, opts) {
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.accountSid)}/Messages.json`,
        {
          method: 'POST',
          headers: { authorization: `Basic ${auth}`, 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ To: to, From: cfg.from, Body: body }),
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!res.ok) throw new Error(`Twilio send failed (${res.status})`);
      const j = (await res.json()) as { sid: string };
      await (
        await getDb()
      )
        .insert(smsLog)
        .values({ direction: 'out', phone: to, body, ticketId: opts?.ticketId ?? null });
      return { id: j.sid };
    },
    async parseInbound(req) {
      // Twilio posts application/x-www-form-urlencoded: From, Body, MessageSid.
      const f = await req.formData();
      return {
        from: String(f.get('From') ?? ''),
        body: String(f.get('Body') ?? ''),
        providerId: String(f.get('MessageSid') ?? '') || undefined,
      };
    },
  };
}
