import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { bookings, documents, guardianEvents, tickets, tripMembers, trips, type Db } from '@ht/db';
import { addDaysToDateString, localDateString } from '@ht/shared';
import { adapters } from '../adapters';
import { feedbackPrompts } from './feedback';
import { selectNudge } from './nudges';
import { tripNow, tripTiming } from './trips';

type Trip = typeof trips.$inferSelect;

/** Pick the hotel the traveller is at (or heading to) for weather. */
function weatherSpot(rows: (typeof bookings.$inferSelect)[], now: Date) {
  const hotels = rows.filter((b) => b.type === 'hotel' && b.lat != null && b.lng != null);
  return (
    hotels.find((h) => h.startAt <= now && (!h.endAt || h.endAt > now)) ??
    hotels.find((h) => h.startAt > now) ??
    hotels.at(-1)
  );
}

/** Live (online-only) data for Trip Home; the static bits come from the offline pack. */
export async function getTripHome(db: Db, trip: Trip, profileId?: string | null) {
  const now = await tripNow(db, trip.id);
  const timing = tripTiming(trip, now);
  const [rows, openTickets, events, passportCount, memberCount] = await Promise.all([
    db.select().from(bookings).where(eq(bookings.tripId, trip.id)),
    db
      .select({ id: tickets.id, severity: tickets.severity, status: tickets.status, topic: tickets.topic })
      .from(tickets)
      .where(and(eq(tickets.tripId, trip.id), ne(tickets.status, 'resolved'))),
    db
      .select()
      .from(guardianEvents)
      .where(eq(guardianEvents.tripId, trip.id))
      .orderBy(desc(guardianEvents.detectedAt))
      .limit(5),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(documents)
      .where(and(eq(documents.tripId, trip.id), eq(documents.kind, 'passport'))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(tripMembers)
      .where(eq(tripMembers.tripId, trip.id)),
  ]);
  const spot = weatherSpot(rows, now);
  const today = localDateString(now, trip.timezone);
  let weather = null;
  if (spot?.lat != null && spot.lng != null) {
    const date = timing.phase === 'pre_trip' ? trip.startDate : today;
    weather = { city: spot.locationName, ...(await adapters().weather.getDaily(spot.lat, spot.lng, date)) };
  }
  // At most one feed card + one feedback ask (staff viewing a trip get neither).
  const [nudge, prompts] = profileId
    ? await Promise.all([
        selectNudge(db, trip, profileId, { rainProbability: weather?.rainProbabilityMax ?? null }),
        feedbackPrompts(db, trip.id, profileId),
      ])
    : [null, []];
  return {
    ...timing,
    nudge,
    feedbackPrompt: prompts[0] ?? null,
    today,
    tomorrow: addDaysToDateString(today, 1),
    visaStatus: trip.visaStatus,
    visaUpdatedAt: trip.visaUpdatedAt,
    packVersion: trip.offlinePackVersion,
    weather,
    openTickets,
    guardian: events.map((e) => ({
      id: e.id,
      kind: e.kind,
      bookingId: e.bookingId,
      detectedAt: e.detectedAt,
      actionStatus: e.actionStatus,
      actionTaken: e.actionTaken,
      travellerMessage: e.travellerMessage,
      data: e.data,
      seenAt: e.seenAt,
    })),
    passportsUploaded: passportCount[0]?.n ?? 0,
    members: memberCount[0]?.n ?? 0,
    hasInsurance: rows.some((b) => b.type === 'insurance' && b.status !== 'cancelled'),
  };
}
