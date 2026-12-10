import { asc, eq } from 'drizzle-orm';
import { bookings, guardianEvents, trips, type Db } from '@ht/db';
import { addDaysToDateString } from '@ht/shared';
import { tripNow, tripTiming } from './trips';

type Trip = typeof trips.$inferSelect;

/** Bookings grouped by trip day, with Guardian actions inline ("by Avni Guardian"). */
export async function getTimeline(db: Db, trip: Trip) {
  const [rows, events] = await Promise.all([
    db.select().from(bookings).where(eq(bookings.tripId, trip.id)).orderBy(asc(bookings.startAt)),
    db.select().from(guardianEvents).where(eq(guardianEvents.tripId, trip.id)),
  ]);
  const days = new Map<number, { dayIndex: number; date: string; items: unknown[] }>();
  for (const b of rows) {
    const d = days.get(b.dayIndex) ?? {
      dayIndex: b.dayIndex,
      date: addDaysToDateString(trip.startDate, b.dayIndex - 1),
      items: [],
    };
    const { mockFail: _mf, ...rest } = b;
    d.items.push({
      ...rest,
      guardian: events
        .filter((e) => e.bookingId === b.id)
        .map((e) => ({
          id: e.id,
          kind: e.kind,
          actionTaken: e.actionTaken,
          actionStatus: e.actionStatus,
          detectedAt: e.detectedAt,
        })),
    });
    days.set(b.dayIndex, d);
  }
  return {
    ...tripTiming(trip, await tripNow(db, trip.id)),
    days: [...days.values()].sort((a, b) => a.dayIndex - b.dayIndex),
  };
}
