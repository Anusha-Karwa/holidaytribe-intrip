import { eq } from 'drizzle-orm';
import { trips, type Db } from '@ht/db';
import { pushAllowedNow, type PushKind } from '@ht/shared';
import { tripNow } from '../services/trips';
import type { PushAdapter } from './types';

/**
 * Quiet hours (BUILD_SPEC §8.4): 22:00–07:00 trip-local, routine pushes go to the in-app inbox only.
 * Guardian SEV1/SEV2, ticket replies and staff pages always go through. Needs `data.tripId` + `data.kind`.
 */
export function withQuietHours(inner: PushAdapter, getDb: () => Promise<Db>): PushAdapter {
  return {
    async send(profileId, title, body, data) {
      const tripId = typeof data?.tripId === 'string' ? data.tripId : null;
      const kind = (typeof data?.kind === 'string' ? data.kind : 'other') as PushKind;
      if (tripId && !data?.inboxOnly) {
        const db = await getDb();
        const [trip] = await db
          .select({ tz: trips.timezone })
          .from(trips)
          .where(eq(trips.id, tripId))
          .limit(1);
        if (trip) {
          const now = await tripNow(db, tripId);
          const severity = typeof data?.severity === 'string' ? data.severity : null;
          if (!pushAllowedNow({ kind, severity, now, timezone: trip.tz }))
            return inner.send(profileId, title, body, { ...data, inboxOnly: true, quietHours: true });
        }
      }
      return inner.send(profileId, title, body, data);
    },
  };
}
