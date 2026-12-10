import { eq } from 'drizzle-orm';
import { profiles } from '@ht/db';
import { PERSONAS } from '@ht/db/seed';
import { demoLoginSchema } from '@ht/shared';
import { issueTokens } from '@/lib/auth/jwt';
import { getDb } from '@/lib/db';
import { env } from '@/lib/env';
import { json, notFound, parseJson, route } from '@/lib/http';
import { claimsFor, publicProfile } from '@/lib/services/profiles';

/** DEMO_MODE only: sign in as a seeded persona (Priya, Rohit, Arjun, Meera, ops, admin). */
export const POST = route(async (req) => {
  if (!env().DEMO_MODE) throw notFound();
  const { persona } = await parseJson(req, demoLoginSchema);
  const [p] = await (
    await getDb()
  )
    .select()
    .from(profiles)
    .where(eq(profiles.id, PERSONAS[persona].id))
    .limit(1);
  if (!p) throw notFound('Demo persona not found. Run pnpm db:seed.');
  return json({ ...(await issueTokens(claimsFor(p))), profile: publicProfile(p) });
});
