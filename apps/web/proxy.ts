import { NextResponse, type NextRequest } from 'next/server';

/**
 * CORS for the Expo web build (native apps don't need it). Allowed origins come from
 * CORS_ORIGINS (comma separated); in development any localhost / LAN origin is allowed.
 * Auth is Bearer tokens (not cookies) for the app, so credentials are not allowed cross-origin.
 */
function allowed(origin: string | null): boolean {
  if (!origin) return false;
  const list = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.includes(origin)) return true;
  return (
    process.env.NODE_ENV !== 'production' &&
    /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)
  );
}

export function proxy(req: NextRequest) {
  const origin = req.headers.get('origin');
  const ok = allowed(origin);
  const headers: Record<string, string> = ok
    ? {
        'Access-Control-Allow-Origin': origin!,
        'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'authorization,content-type',
        'Access-Control-Max-Age': '600',
        Vary: 'Origin',
      }
    : {};
  if (req.method === 'OPTIONS') return new NextResponse(null, { status: ok ? 204 : 403, headers });
  const res = NextResponse.next();
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}

export const config = { matcher: ['/api/:path*'] };
