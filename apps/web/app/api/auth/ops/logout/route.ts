import { OPS_COOKIE } from '@/lib/auth/session';
import { json, route } from '@/lib/http';

export const POST = route(async () => {
  const res = json({ ok: true });
  res.headers.append('set-cookie', `${OPS_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  return res;
});
