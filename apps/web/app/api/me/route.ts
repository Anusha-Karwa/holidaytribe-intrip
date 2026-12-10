import { eq } from 'drizzle-orm';
import { profiles } from '@ht/db';
import { updateMeSchema } from '@ht/shared';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, notFound, parseJson, route } from '@/lib/http';
import { publicProfile } from '@/lib/services/profiles';

export const GET = route(async (req) => {
  const claims = await requireAuth(req);
  const [p] = await (await getDb()).select().from(profiles).where(eq(profiles.id, claims.sub)).limit(1);
  if (!p) throw notFound();
  return json({ profile: publicProfile(p) });
});

export const PATCH = route(async (req) => {
  const claims = await requireAuth(req);
  const patch = await parseJson(req, updateMeSchema);
  const [p] = await (
    await getDb()
  )
    .update(profiles)
    .set(patch)
    .where(eq(profiles.id, claims.sub))
    .returning();
  if (!p) throw notFound();
  return json({ profile: publicProfile(p) });
});
