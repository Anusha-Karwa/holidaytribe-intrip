import { and, asc, desc, eq, gte, lt, ne } from 'drizzle-orm';
import { bookings, guardianEvents, profiles, tickets, tripMembers, trips, type Db } from '@ht/db';
import {
  formatIST,
  formatTripTime,
  getTripPhase,
  localDateString,
  tripDayIndex,
  zonedToUtc,
  addDaysToDateString,
} from '@ht/shared';
import type { AvniPromptVars } from './prompts/avni';
import { tripNow } from '../services/trips';

type Trip = typeof trips.$inferSelect;
type Profile = typeof profiles.$inferSelect;
type Member = typeof tripMembers.$inferSelect;
type Booking = typeof bookings.$inferSelect;

export interface AvniCtx {
  db: Db;
  trip: Trip;
  profile: Profile;
  /** Caller's membership; null for staff. */
  member: Member | null;
  staff: boolean;
  now: Date;
  language: 'en' | 'hi' | 'hinglish';
}

export async function loadAvniCtx(
  db: Db,
  trip: Trip,
  profileId: string,
  member: Member | null,
  staff: boolean,
): Promise<AvniCtx> {
  const [profile] = await db.select().from(profiles).where(eq(profiles.id, profileId)).limit(1);
  if (!profile) throw new Error('profile_not_found');
  return { db, trip, profile, member, staff, now: await tripNow(db, trip.id), language: 'en' };
}

/** Bookings that touch a trip-local date (YYYY-MM-DD). */
export async function bookingsOnDate(db: Db, trip: Trip, date: string): Promise<Booking[]> {
  const from = zonedToUtc(`${date}T00:00:00`, trip.timezone);
  const to = zonedToUtc(`${addDaysToDateString(date, 1)}T00:00:00`, trip.timezone);
  return db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.tripId, trip.id),
        gte(bookings.startAt, from),
        lt(bookings.startAt, to),
        ne(bookings.status, 'cancelled'),
      ),
    )
    .orderBy(asc(bookings.startAt));
}

export function bookingLine(b: Booking, tz: string) {
  return `${formatTripTime(b.startAt, tz)} ${b.title}${b.locationName ? ` (${b.locationName})` : ''}`;
}

/** Structured trip context: the `get_trip_context` tool result and the prompt variables. */
export async function tripContext(c: AvniCtx) {
  const { db, trip, now } = c;
  const tz = trip.timezone;
  const today = localDateString(now, tz);
  const [todayItems, tomorrowItems, members, openTickets, events] = await Promise.all([
    bookingsOnDate(db, trip, today),
    bookingsOnDate(db, trip, addDaysToDateString(today, 1)),
    db.select().from(tripMembers).where(eq(tripMembers.tripId, trip.id)),
    db
      .select({ id: tickets.id, severity: tickets.severity, topic: tickets.topic, status: tickets.status })
      .from(tickets)
      .where(and(eq(tickets.tripId, trip.id), ne(tickets.status, 'resolved'))),
    db
      .select()
      .from(guardianEvents)
      .where(eq(guardianEvents.tripId, trip.id))
      .orderBy(desc(guardianEvents.detectedAt))
      .limit(5),
  ]);
  const phase = getTripPhase(trip, now);
  return {
    trip: {
      code: trip.code,
      title: trip.title,
      country: trip.destinationCountry,
      cities: trip.destinationCities,
      startDate: trip.startDate,
      endDate: trip.endDate,
      timezone: tz,
    },
    phase,
    dayIndex: tripDayIndex(trip, now),
    localTime: formatTripTime(now, tz),
    istTime: formatIST(now),
    today: todayItems.map((b) => ({
      id: b.id,
      type: b.type,
      title: b.title,
      time: formatTripTime(b.startAt, tz),
      location: b.locationName,
      status: b.status,
    })),
    tomorrow: tomorrowItems.map((b) => ({
      id: b.id,
      type: b.type,
      title: b.title,
      time: formatTripTime(b.startAt, tz),
      location: b.locationName,
    })),
    members: members.map((m) => ({
      name: m.name,
      relation: m.relation,
      ageGroup: m.ageGroup,
      age: m.age,
      foodPref: m.foodPref,
      role: m.role,
    })),
    profile: {
      name: c.profile.fullName,
      foodPref: c.profile.foodPref,
      pace: c.profile.pace,
      language: c.profile.preferredLanguage,
    },
    openTickets,
    guardianEvents: events.map((e) => ({
      kind: e.kind,
      detectedAt: e.detectedAt.toISOString(),
      action: e.actionTaken,
      message: e.travellerMessage,
    })),
  };
}

export async function promptVars(c: AvniCtx): Promise<AvniPromptVars> {
  const ctx = await tripContext(c);
  const lastSeen = c.profile.lastSeenAt ? (c.now.getTime() - c.profile.lastSeenAt.getTime()) / 60_000 : null;
  return {
    traveller_name: c.profile.fullName.split(' ')[0] ?? c.profile.fullName,
    member_role: c.staff
      ? 'Holiday Tribe team member'
      : c.member?.role === 'lead'
        ? 'trip lead'
        : 'co-traveller',
    trip_title: c.trip.title,
    phase: ctx.phase,
    local_time: ctx.localTime,
    timezone: c.trip.timezone,
    ist_time: ctx.istTime,
    today_summary: ctx.today.length
      ? ctx.today.map((b) => `${b.time} ${b.title}`).join('; ')
      : 'nothing booked today',
    members_summary: ctx.members.map((m) => `${m.name}${m.relation ? ` (${m.relation})` : ''}`).join(', '),
    food_pref: c.profile.foodPref ?? 'not set',
    pace: c.profile.pace ?? 'not set',
    has_kids: ctx.members.some((m) => m.ageGroup === 'child') ? 'yes' : 'no',
    has_elders: ctx.members.some((m) => m.ageGroup === 'senior') ? 'yes' : 'no',
    open_tickets_summary: ctx.openTickets.length
      ? ctx.openTickets.map((t) => `${t.severity} ${t.topic} (${t.status})`).join('; ')
      : 'none',
    guardian_summary: ctx.guardianEvents.length
      ? ctx.guardianEvents.map((e) => e.message ?? e.kind).join('; ')
      : 'none',
    connectivity:
      lastSeen === null ? 'unknown' : lastSeen < 15 ? 'online' : `last seen ${Math.round(lastSeen)} min ago`,
  };
}
