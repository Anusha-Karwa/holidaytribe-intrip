import { eq } from 'drizzle-orm';
import { demoClock, trips, type Db } from '@ht/db';
import { demoPresetInstant, type DemoPreset } from '@ht/shared';

type Trip = typeof trips.$inferSelect;

/** Set (or clear with null) the simulated "now" for a trip. Returns the effective now. */
export async function setDemoClock(
  db: Db,
  trip: Trip,
  target: { preset?: DemoPreset; at?: string; reset?: boolean },
) {
  if (target.reset) {
    await db.delete(demoClock).where(eq(demoClock.tripId, trip.id));
    return null;
  }
  const at = target.preset ? demoPresetInstant(trip, target.preset) : new Date(target.at!);
  await db
    .insert(demoClock)
    .values({ tripId: trip.id, simulatedNow: at })
    .onConflictDoUpdate({ target: demoClock.tripId, set: { simulatedNow: at, updatedAt: new Date() } });
  return at;
}
