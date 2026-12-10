import { SignJWT, jwtVerify } from 'jose';
import type { AuthClaims, AuthTokens, Role } from '@ht/shared';
import { env } from '../env';
import { unauthorized } from '../http';

const ACCESS_TTL_S = 24 * 60 * 60; // 1 day
const REFRESH_TTL_S = 30 * 24 * 60 * 60; // 30 days
const ISSUER = 'holidaytribe-intrip';

const key = () => new TextEncoder().encode(env().JWT_SECRET);

async function sign(claims: AuthClaims, typ: 'access' | 'refresh', ttl: number) {
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const token = await new SignJWT({ role: claims.role, phone: claims.phone, email: claims.email, typ })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key());
  return { token, expiresAt: new Date(exp * 1000).toISOString() };
}

export async function issueTokens(claims: AuthClaims): Promise<AuthTokens> {
  const a = await sign(claims, 'access', ACCESS_TTL_S);
  const r = await sign(claims, 'refresh', REFRESH_TTL_S);
  return {
    accessToken: a.token,
    refreshToken: r.token,
    accessExpiresAt: a.expiresAt,
    refreshExpiresAt: r.expiresAt,
  };
}

export async function verifyToken(token: string, typ: 'access' | 'refresh'): Promise<AuthClaims> {
  try {
    const { payload } = await jwtVerify(token, key(), { issuer: ISSUER, algorithms: ['HS256'] });
    if (payload.typ !== typ || !payload.sub) throw new Error('wrong token type');
    return {
      sub: payload.sub,
      role: payload.role as Role,
      phone: payload.phone as string | undefined,
      email: payload.email as string | undefined,
    };
  } catch {
    throw unauthorized();
  }
}
