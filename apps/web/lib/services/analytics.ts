import { analyticsEvents, type Db } from '@ht/db';

/** Mirror key events to analytics_events (BUILD_SPEC §17). Never throws. */
export async function track(
  db: Db,
  name: string,
  props: Record<string, unknown> = {},
  ids: { profileId?: string | null; tripId?: string | null } = {},
) {
  try {
    await db
      .insert(analyticsEvents)
      .values({ name, props, profileId: ids.profileId ?? null, tripId: ids.tripId ?? null });
  } catch (err) {
    console.warn('[analytics] failed to record', name, (err as Error).message);
  }
}
