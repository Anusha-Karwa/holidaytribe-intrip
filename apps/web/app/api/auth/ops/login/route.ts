import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { profiles } from '@ht/db';
import { opsLoginSchema } from '@ht/shared';
import { issueTokens } from '@/lib/auth/jwt';
import { OPS_COOKIE } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { env } from '@/lib/env';
import { json, parseJson, route, unauthorized } from '@/lib/http';
import { claimsFor, publicProfile } from '@/lib/services/profiles';

export const POST = route(async (req) => {
  const { email, password } = await parseJson(req, opsLoginSchema);
  const [p] = await (
    await getDb()
  )
    .select()
    .from(profiles)
    .where(eq(profiles.email, email.toLowerCase()))
    .limit(1);
  const ok =
    p?.passwordHash &&
    (p.role === 'ops' || p.role === 'admin') &&
    (await bcrypt.compare(password, p.passwordHash));
  if (!p || !ok) throw unauthorized('Email or password is incorrect.');
  const tokens = await issueTokens(claimsFor(p));
  const res = json({ ...tokens, profile: publicProfile(p) });
  const secure = env().NODE_ENV === 'production' ? '; Secure' : '';
  res.headers.append(
    'set-cookie',
    `${OPS_COOKIE}=${tokens.accessToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`,
  );
  return res;
});
