import { asc, eq, inArray } from 'drizzle-orm';
import { bookings, demoClock, tripMembers, trips, type Db } from '@ht/db';
import { daysUntilStart, effectiveNow, getTripPhase, tripDayIndex } from '@ht/shared';

type Trip = typeof trips.$inferSelect;

/** The trip's effective "now": demo_clock.simulated_now if set, else the real clock. The app never trusts the phone clock. */
export async function tripNow(db: Db, tripId: string, real = new Date()): Promise<Date> {
  const [row] = await db.select().from(demoClock).where(eq(demoClock.tripId, tripId)).limit(1);
  return effectiveNow(row?.simulatedNow ?? null, real);
}

export function tripTiming(trip: Trip, now: Date) {
  const t = { startDate: trip.startDate, endDate: trip.endDate, timezone: trip.timezone };
  return {
    now: now.toISOString(),
    phase: getTripPhase(t, now),
    daysUntilStart: daysUntilStart(t, now),
    dayIndex: tripDayIndex(t, now),
  };
}

export async function listTripsForProfile(db: Db, profileId: string) {
  const memberships = await db.select().from(tripMembers).where(eq(tripMembers.profileId, profileId));
  if (memberships.length === 0) return [];
  const rows = await db
    .select()
    .from(trips)
    .where(
      inArray(
        trips.id,
        memberships.map((m) => m.tripId),
      ),
    )
    .orderBy(asc(trips.startDate));
  return Promise.all(
    rows.map(async (t) => ({
      ...t,
      ...tripTiming(t, await tripNow(db, t.id)),
      myRole: memberships.find((m) => m.tripId === t.id)!.role,
    })),
  );
}

export async function getTripDetail(db: Db, trip: Trip) {
  const [members, bookingRows] = await Promise.all([
    db.select().from(tripMembers).where(eq(tripMembers.tripId, trip.id)),
    db.select().from(bookings).where(eq(bookings.tripId, trip.id)).orderBy(asc(bookings.startAt)),
  ]);
  const now = await tripNow(db, trip.id);
  return {
    trip: { ...trip, ...tripTiming(trip, now) },
    members: members.map(({ phone: _p, ...m }) => m), // co-travellers' phone numbers are not exposed
    bookings: bookingRows.map(({ mockFail: _mf, ...b }) => b),
  };
}
