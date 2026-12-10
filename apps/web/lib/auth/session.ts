import type { AuthClaims, Role } from '@ht/shared';
import { forbidden, unauthorized } from '../http';
import { verifyToken } from './jwt';

export const OPS_COOKIE = 'ht_ops_session';

function tokenFrom(req: Request): string | undefined {
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Bearer ')) return auth.slice(7).trim();
  // Ops Console uses an httpOnly cookie.
  const cookie = req.headers.get('cookie');
  const match = cookie?.match(new RegExp(`(?:^|;\\s*)${OPS_COOKIE}=([^;]+)`));
  return match?.[1];
}

/** Verify the access token; optionally require one of `roles`. */
export async function requireAuth(req: Request, roles?: Role[]): Promise<AuthClaims> {
  const token = tokenFrom(req);
  if (!token) throw unauthorized();
  const claims = await verifyToken(token, 'access');
  if (roles && !roles.includes(claims.role)) throw forbidden();
  return claims;
}

export const isStaff = (c: AuthClaims) => c.role === 'ops' || c.role === 'admin';
