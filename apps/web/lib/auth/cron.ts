import { timingSafeEqual, createHmac } from 'node:crypto';
import { env } from '../env';
import { unauthorized } from '../http';

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Cron endpoints: Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; `x-cron-secret` also works. */
export function requireCron(req: Request) {
  const secret = env().CRON_SECRET;
  const auth = req.headers.get('authorization');
  const given = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : req.headers.get('x-cron-secret');
  if (!given || !safeEqual(given, secret)) throw unauthorized('Cron secret missing or wrong.');
}

/** Twilio request signature: base64(HMAC-SHA1(authToken, url + sorted(key+value)…)). */
export function twilioSignatureValid(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string | null,
): boolean {
  if (!signature) return false;
  const data = Object.keys(params)
    .sort()
    .reduce((acc, k) => acc + k + params[k], url);
  const expected = createHmac('sha1', authToken).update(data).digest('base64');
  return safeEqual(expected, signature);
}
