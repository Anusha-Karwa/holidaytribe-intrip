import { PERSONAS } from '@ht/db/seed';
import { POST as demoLogin } from '@/app/api/auth/demo-login/route';

export const BASE = 'http://localhost:3000';

export function req(
  path: string,
  init: { method?: string; body?: unknown; token?: string; headers?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  return new Request(`${BASE}${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

export const ctx = <P extends Record<string, string>>(params: P) => ({ params: Promise.resolve(params) });

export async function loginAs(persona: keyof typeof PERSONAS): Promise<string> {
  const res = await demoLogin(req('/api/auth/demo-login', { body: { persona } }), undefined);
  if (res.status !== 200) throw new Error(`demo login failed: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { accessToken: string }).accessToken;
}
