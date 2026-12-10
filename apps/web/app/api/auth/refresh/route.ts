import { eq } from 'drizzle-orm';
import { profiles } from '@ht/db';
import { refreshSchema } from '@ht/shared';
import { issueTokens, verifyToken } from '@/lib/auth/jwt';
import { getDb } from '@/lib/db';
import { json, parseJson, route, unauthorized } from '@/lib/http';
import { claimsFor } from '@/lib/services/profiles';

export const POST = route(async (req) => {
  const { refreshToken } = await parseJson(req, refreshSchema);
  const claims = await verifyToken(refreshToken, 'refresh');
  const [p] = await (await getDb()).select().from(profiles).where(eq(profiles.id, claims.sub)).limit(1);
  if (!p) throw unauthorized();
  return json(await issueTokens(claimsFor(p)));
});
