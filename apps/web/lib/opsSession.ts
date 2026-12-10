import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { profiles } from '@ht/db';
import { verifyToken } from './auth/jwt';
import { OPS_COOKIE } from './auth/session';
import { getDb } from './db';

/** Server components: the signed-in ops/admin user, or redirect to /login. */
export async function requireOpsPage() {
  const token = (await cookies()).get(OPS_COOKIE)?.value;
  if (!token) redirect('/login');
  let claims;
  try {
    claims = await verifyToken(token, 'access');
  } catch {
    redirect('/login');
  }
  if (claims.role !== 'ops' && claims.role !== 'admin') redirect('/login');
  const [p] = await (
    await getDb()
  )
    .select({ fullName: profiles.fullName, email: profiles.email })
    .from(profiles)
    .where(eq(profiles.id, claims.sub))
    .limit(1);
  if (!p) redirect('/login');
  return { ...claims, name: p.fullName, email: p.email };
}
