import { getDb } from '@/lib/db';
import { badRequest, HttpError, json, parseJson, route, type Params } from '@/lib/http';
import { landingSignup } from '@/lib/services/referrals';
import { landingSignupSchema } from '@ht/shared';

// Public endpoint: a small in-memory limiter per IP keeps casual abuse out (MVP; use a shared store at scale).
const hits = new Map<string, number[]>();
const WINDOW_MS = 10 * 60_000;
const MAX = 10;
function limit(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX)
    throw new HttpError(429, 'rate_limited', 'Too many tries. Please wait a few minutes.');
  recent.push(now);
  hits.set(ip, recent);
}

/** Travel Circle landing sign-up (demo): records the friend's phone → `signed_up`. */
export const POST = route<Params<{ code: string }>>(async (req, { params }) => {
  const code = (await params).code;
  if (!/^[A-Za-z0-9]{4,20}$/.test(code)) throw badRequest('This invite link is not valid.');
  limit(req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local');
  const body = await parseJson(req, landingSignupSchema);
  const r = await landingSignup(await getDb(), code, body.phone, body.name);
  return json({ ok: true, referrerFirstName: r.referrerFirstName, duplicate: r.duplicate });
});
