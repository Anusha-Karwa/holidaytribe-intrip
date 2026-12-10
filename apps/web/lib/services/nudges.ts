import { and, eq, isNull } from 'drizzle-orm';
import { addonCatalog, bookings, feedback, nudges, supplierItems, tickets, trips, type Db } from '@ht/db';
import {
  addDaysToDateString,
  addonReason,
  getTripPhase,
  isOpenTicket,
  localDateString,
  nextTripIdeas,
  pickAddon,
  REFERRAL_TITLES,
  referralEligible,
  referralMoment,
  scarcityLabel,
  zonedToUtc,
  type AddonLite,
  type Phase,
  type TicketLite,
} from '@ht/shared';
import { notFound } from '../http';
import { track } from './analytics';
import { tripNow } from './trips';

type Trip = typeof trips.$inferSelect;
type Booking = typeof bookings.$inferSelect;
type Nudge = typeof nudges.$inferSelect;

const BUSY_TYPES = new Set(['activity', 'transfer', 'flight']);
const DAY_START = 8 * 60;
const DAY_END = 21 * 60;

interface FreeWindow {
  date: string;
  startMin: number;
  endMin: number;
}

/** Free windows (08:00–21:00 trip-local) today and tomorrow, between activities/transfers/flights. */
export function freeWindows(trip: Trip, rows: Booking[], now: Date): FreeWindow[] {
  const today = localDateString(now, trip.timezone);
  const out: FreeWindow[] = [];
  for (const date of [today, addDaysToDateString(today, 1)]) {
    if (date < trip.startDate || date > trip.endDate) continue;
    const dayStart = zonedToUtc(`${date}T00:00:00`, trip.timezone).getTime();
    const toMin = (d: Date) => Math.round((d.getTime() - dayStart) / 60_000);
    const busy = rows
      .filter((b) => BUSY_TYPES.has(b.type) && b.status !== 'cancelled')
      .map((b) => [toMin(b.startAt), toMin(b.endAt ?? new Date(b.startAt.getTime() + 2 * 3600_000))] as const)
      .filter(([s, e]) => e > DAY_START && s < DAY_END)
      .sort((a, b) => a[0] - b[0]);
    let cursor = date === today ? Math.max(DAY_START, toMin(now)) : DAY_START;
    for (const [s, e] of busy) {
      if (s > cursor) out.push({ date, startMin: cursor, endMin: Math.min(s, DAY_END) });
      cursor = Math.max(cursor, e);
    }
    if (cursor < DAY_END) out.push({ date, startMin: cursor, endMin: DAY_END });
  }
  return out.filter((w) => w.endMin - w.startMin >= 30);
}

const hhmm = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** First catalog slot that fits a free window (start + duration inside it). */
function slotFor(a: typeof addonCatalog.$inferSelect, windows: FreeWindow[]) {
  for (const w of windows)
    for (const t of a.availableSlots.times) {
      const s = toMinutes(t);
      if (s >= w.startMin && s + a.durationMinutes <= w.endMin) return { date: w.date, time: hhmm(s) };
    }
  return null;
}

/** The hotel the traveller is in now (or next), for "same city". */
async function currentCity(db: Db, trip: Trip, rows: Booking[], now: Date) {
  const hotels = rows.filter((b) => b.type === 'hotel' && b.status !== 'cancelled');
  const h =
    hotels.find((b) => b.startAt <= now && (!b.endAt || b.endAt > now)) ??
    hotels.find((b) => b.startAt > now);
  if (!h) return { city: null, hotel: null };
  if (h.supplierItemId) {
    const [si] = await db
      .select({ city: supplierItems.destinationCity })
      .from(supplierItems)
      .where(eq(supplierItems.id, h.supplierItemId))
      .limit(1);
    if (si) return { city: si.city, hotel: h };
  }
  const city = trip.destinationCities.find((c) => `${h.title} ${h.locationName ?? ''}`.includes(c)) ?? null;
  return { city, hotel: h };
}

export const toNudgeView = (n: Nudge) => ({ id: n.id, kind: n.kind, payload: n.payload });

/**
 * At most one card for Trip Home (§13): an open card shown earlier today stays; otherwise referral
 * (after a happy moment) → add-on (max one a day) → next-trip ideas (post-trip). Creates the nudge row.
 */
export async function selectNudge(
  db: Db,
  trip: Trip,
  profileId: string,
  opts: { rainProbability?: number | null } = {},
) {
  const now = await tripNow(db, trip.id);
  const phase: Phase = getTripPhase(trip, now);
  const today = localDateString(now, trip.timezone);
  const [mine, tix, given, rows] = await Promise.all([
    db
      .select()
      .from(nudges)
      .where(and(eq(nudges.tripId, trip.id), eq(nudges.profileId, profileId))),
    db
      .select({ severity: tickets.severity, status: tickets.status, createdAt: tickets.createdAt })
      .from(tickets)
      .where(eq(tickets.tripId, trip.id)),
    db
      .select({ rating: feedback.rating, bookingId: feedback.bookingId, tags: feedback.tags })
      .from(feedback)
      .where(and(eq(feedback.tripId, trip.id), eq(feedback.profileId, profileId))),
    db.select().from(bookings).where(eq(bookings.tripId, trip.id)),
  ]);
  const cards = mine.filter((n) => n.kind !== 'feedback');
  const openTicket = tix.some(isOpenTicket);

  // A card already shown today and not acted on stays put (no reshuffling).
  const shownToday = cards.find(
    (n) =>
      !n.dismissedAt &&
      !n.actedAt &&
      localDateString(n.createdAt, trip.timezone) === today &&
      n.phase === phase,
  );
  if (shownToday) {
    if (shownToday.kind !== 'referral' && openTicket) return null;
    if (shownToday.kind === 'referral' && !referralStillOk(shownToday, tix, given, new Date())) return null;
    return toNudgeView(shownToday);
  }

  // 1. Referral after a happy moment.
  const typeById = new Map(rows.map((b) => [b.id, b.type]));
  const hadPeak = given.some(
    (f) => f.rating === 5 && f.bookingId && typeById.get(f.bookingId) === 'activity',
  );
  const moment = referralMoment({ phase, visaStatus: trip.visaStatus, hadPeakActivity: hadPeak });
  const ref = referralEligible({
    moment,
    phase,
    // Ticket recency is real elapsed time (tickets are stamped with the real clock, even in demo mode).
    now: new Date(),
    shownThisPhase: cards.filter((n) => n.kind === 'referral' && n.phase === phase).length,
    tickets: tix,
    minRatingThisTrip: given.length ? Math.min(...given.map((f) => f.rating)) : null,
  });
  if (ref.ok && moment)
    return create(db, trip, profileId, phase, now, 'referral', { moment, title: REFERRAL_TITLES[moment] });

  // 2. One add-on suggestion a day.
  if (phase !== 'post_trip') {
    const windows = freeWindows(trip, rows, now);
    const { city, hotel } = await currentCity(db, trip, rows, now);
    const catalog = await db.select().from(addonCatalog);
    const local = catalog.filter(
      (a) =>
        trip.destinationCities.includes(a.destinationCity) ||
        a.destinationCity === trip.destinationCountry ||
        a.tags.includes('pre_trip'),
    );
    const lite: AddonLite[] = local.map((a) => ({
      id: a.id,
      title: a.title,
      category: a.category,
      destinationCity: a.destinationCity,
      pricePaisePerPerson: a.pricePaisePerPerson,
      durationMinutes: a.durationMinutes,
      tags: a.tags,
      slotsLeft: a.availableSlots.remainingPerSlot,
    }));
    const addonsShownToday = cards.filter(
      (n) => n.kind === 'addon' && localDateString(n.createdAt, trip.timezone) === today,
    ).length;
    const best = pickAddon(lite, {
      phase,
      now,
      timezone: trip.timezone,
      hasOpenTicket: openTicket,
      shownToday: addonsShownToday,
      longestFreeWindowMinutes: Math.max(0, ...windows.map((w) => w.endMin - w.startMin)),
      hasKids: trip.hasKids,
      hasElders: trip.hasElders,
      occasion: trip.occasion,
      rainProbability: opts.rainProbability ?? null,
      currentCity: city,
      dismissedCategories: cards
        .filter((n) => n.kind === 'addon' && n.dismissedAt)
        .map((n) => String(n.payload.category ?? '')),
      budgetBand: trip.budgetBand,
      bookedAddonIds: rows
        .filter((b) => b.status !== 'cancelled' && typeof b.details.addonId === 'string')
        .map((b) => String(b.details.addonId)),
    });
    if (best) {
      const a = local.find((x) => x.id === best.addon.id)!;
      const slot = phase === 'in_trip' ? slotFor(a, windows) : null;
      return create(db, trip, profileId, phase, now, 'addon', {
        addonId: a.id,
        title: a.title,
        description: a.description,
        category: a.category,
        pricePaisePerPerson: a.pricePaisePerPerson,
        slotsLeft: scarcityLabel(best.addon.slotsLeft),
        reason: addonReason(best, opts.rainProbability ?? null),
        score: best.score,
        anchorBookingId: hotel?.id ?? null,
        // What the "See details" tap asks for (a quote; nothing is booked until the Price Card confirm).
        request: {
          kind: 'add_activity',
          payload: { addonId: a.id, ...(slot ?? {}) },
        },
      });
    }
  }

  // 3. Next-trip ideas once, post-trip.
  if (phase === 'post_trip' && !openTicket && !cards.some((n) => n.kind === 'next_trip')) {
    const tagCounts = new Map<string, number>();
    for (const f of given)
      if (f.rating >= 4) for (const t of f.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
    if (trip.destinationCities.some((c) => /ubud/i.test(c))) topTags.push('villas');
    const ideas = nextTripIdeas({
      destination: `${trip.destinationCountry} ${trip.destinationCities.join(' ')}`,
      topTags,
      hasKids: trip.hasKids,
      occasion: trip.occasion,
    });
    return create(db, trip, profileId, phase, now, 'next_trip', {
      ...ideas,
      url: 'https://www.holidaytribe.com/',
    });
  }
  return null;
}

function referralStillOk(n: Nudge, tix: TicketLite[], given: { rating: number }[], now: Date) {
  return referralEligible({
    moment: (n.payload.moment as 'post_trip') ?? 'post_trip',
    phase: n.phase ?? 'post_trip',
    now,
    shownThisPhase: 0,
    tickets: tix,
    minRatingThisTrip: given.length ? Math.min(...given.map((f) => f.rating)) : null,
  }).ok;
}

async function create(
  db: Db,
  trip: Trip,
  profileId: string,
  phase: Phase,
  now: Date,
  kind: 'referral' | 'addon' | 'next_trip',
  payload: Record<string, unknown>,
) {
  const [n] = await db
    .insert(nudges)
    .values({ tripId: trip.id, profileId, kind, phase, payload, shownAt: now, createdAt: now })
    .returning();
  await track(db, 'nudge_shown', { kind }, { profileId, tripId: trip.id });
  return toNudgeView(n!);
}

async function own(db: Db, id: string, profileId: string) {
  const [n] = await db
    .select()
    .from(nudges)
    .where(and(eq(nudges.id, id), eq(nudges.profileId, profileId)))
    .limit(1);
  if (!n) throw notFound('Card not found.');
  return n;
}

/** "Not for me": the card goes away; for add-ons the category stays hidden for this trip. */
export async function dismissNudge(db: Db, id: string, profileId: string) {
  const n = await own(db, id, profileId);
  if (!n.dismissedAt)
    await db
      .update(nudges)
      .set({ dismissedAt: new Date() })
      .where(and(eq(nudges.id, id), isNull(nudges.dismissedAt)));
  await track(db, 'nudge_dismissed', { kind: n.kind }, { profileId, tripId: n.tripId });
  return { ok: true };
}

export async function actNudge(db: Db, id: string, profileId: string) {
  const n = await own(db, id, profileId);
  if (!n.actedAt) await db.update(nudges).set({ actedAt: new Date() }).where(eq(nudges.id, id));
  await track(db, 'nudge_acted', { kind: n.kind }, { profileId, tripId: n.tripId });
  return { ok: true, nudge: toNudgeView(n) };
}
