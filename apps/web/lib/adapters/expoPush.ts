import { eq } from 'drizzle-orm';
import { notificationsLog, profiles, type Db } from '@ht/db';
import type { PushAdapter } from './types';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const isExpoToken = (t: string | null | undefined): t is string =>
  !!t && /^Expo(nent)?PushToken\[.+\]$/.test(t);

/**
 * Expo push service (free; the access token is optional). Every push is also written to
 * `notifications_log` so the in-app inbox works whichever adapter is active.
 */
export function expoPush(getDb: () => Promise<Db>, accessToken?: string): PushAdapter {
  return {
    async send(profileId, title, body, data) {
      const db = await getDb();
      await db.insert(notificationsLog).values({ profileId, title, body, data: data ?? null });
      if (data?.inboxOnly) return;
      const [p] = await db
        .select({ token: profiles.expoPushToken })
        .from(profiles)
        .where(eq(profiles.id, profileId))
        .limit(1);
      if (!isExpoToken(p?.token)) return;
      try {
        const res = await fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify({
            to: p.token,
            title,
            body,
            data: data ?? {},
            sound: 'default',
            priority: 'high',
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) console.warn('[push:expo] send failed', res.status);
        const out = (await res.json().catch(() => null)) as {
          data?: { status?: string; details?: { error?: string } };
        } | null;
        // A device that uninstalled the app: forget the token.
        if (out?.data?.details?.error === 'DeviceNotRegistered')
          await db.update(profiles).set({ expoPushToken: null }).where(eq(profiles.id, profileId));
      } catch (err) {
        console.warn('[push:expo] send error', (err as Error).message);
      }
    },
  };
}
