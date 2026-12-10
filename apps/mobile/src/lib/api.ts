import { API_URL } from './config';
import { useAuth } from '../stores/auth';
import { useApp } from '../stores/app';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
/** Thrown when there is no network (or "force offline" is on). Screens fall back to the offline pack. */
export class OfflineError extends Error {
  constructor() {
    super('offline');
  }
}

let refreshing: Promise<boolean> | null = null;

async function refreshTokens(): Promise<boolean> {
  const { refreshToken, setTokens, signOut } = useAuth.getState();
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) {
      if (res.status === 401) await signOut();
      return false;
    }
    await setTokens(await res.json());
    return true;
  } catch {
    return false;
  }
}

export interface ApiOptions {
  method?: string;
  body?: unknown;
  form?: FormData;
  auth?: boolean;
  signal?: AbortSignal;
}

/** Tokens load asynchronously from secure storage; don't fire authed requests before that. */
function waitForHydration(): Promise<void> {
  return new Promise((resolve) => {
    const unsub = useAuth.subscribe((st) => {
      if (st.hydrated) {
        unsub();
        resolve();
      }
    });
    if (useAuth.getState().hydrated) {
      unsub();
      resolve();
    }
  });
}

export async function api<T>(path: string, opts: ApiOptions = {}, retried = false): Promise<T> {
  if (useApp.getState().forceOffline) throw new OfflineError();
  if (opts.auth !== false && !useAuth.getState().hydrated) await waitForHydration();
  const headers: Record<string, string> = {};
  const token = useAuth.getState().accessToken;
  if (opts.auth !== false && token) headers.authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? 'POST' : 'GET'),
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      signal: opts.signal,
    });
  } catch {
    throw new OfflineError();
  }
  if (res.status === 401 && opts.auth !== false && !retried) {
    refreshing ??= refreshTokens().finally(() => (refreshing = null));
    if (await refreshing) return api<T>(path, opts, true);
  }
  if (!res.ok) {
    let code = 'error';
    let message = 'Something went wrong. Please try again.';
    try {
      const j = (await res.json()) as { error?: { code: string; message: string } };
      if (j.error) ({ code, message } = j.error);
    } catch {
      /* non-JSON */
    }
    throw new ApiError(res.status, code, message);
  }
  return (await res.json()) as T;
}

export const fileUrl = (path: string | null | undefined) =>
  path ? (path.startsWith('http') ? path : `${API_URL}${path}`) : null;
