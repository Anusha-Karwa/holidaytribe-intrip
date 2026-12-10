import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import {
  addonCatalog,
  bookings,
  guardianEvents,
  messages,
  mockFlightStatus,
  profiles,
  tickets,
  tripMembers,
  trips,
  type Db,
} from '@ht/db';
import {
  addDaysToDateString,
  evaluateDriver,
  evaluateFlight,
  evaluateRain,
  FIXED_IT_REPLY,
  localDateString,
  shouldCheckDriver,
  shouldCheckRain,
  shouldSmsGuardian,
  shouldWatchFlight,
  travellerFixedIt,
  type GuardianDecision,
  type UiCard,
} from '@ht/shared';
import { adapters } from '../adapters';
import { track } from './analytics';
import { createTicket } from './tickets';
import { tripNow, tripTiming } from './trips';

type Trip = typeof trips.$inferSelect;
type Booking = typeof bookings.$inferSelect;
type GEvent = typeof guardianEvents.$inferSelect;

export type GuardianCheck = 'flights' | 'drivers' | 'rain';
export interface RunOptions {
  /** Ignore watch windows (ops simulator "Run Guardian now"). */
  force?: boolean;
  checks?: GuardianCheck[];
  /** Only this booking (simulator). */
  bookingId?: string;
}

const det = (b: Booking) => (b.details ?? {}) as Record<string, unknown>;

/** The transfer's original time (before any Guardian re-time), so repeated runs don't compound. */
const originalStart = (t: Booking) => {
  const g = det(t).guardian as { originalStartAt?: string } | undefined;
  return g?.originalStartAt ? new Date(g.originalStartAt) : t.startAt;
};

async function alreadyLogged(db: Db, tripId: string, kind: GEvent['kind'], key: string) {
  const rows = await db
    .select({ id: guardianEvents.id })
    .from(guardianEvents)
    .where(
      and(
        eq(guardianEvents.tripId, tripId),
        eq(guardianEvents.kind, kind),
        sql`${guardianEvents.data}->>'key' = ${key}`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Push to every traveller on the trip; SMS the lead if the app hasn't been seen for 10 min in-trip. */
async function deliver(db: Db, trip: Trip, now: Date, ev: GEvent, card?: UiCard, severity = 'SEV2') {
  const members = await db
    .select({
      id: profiles.id,
      phone: profiles.phone,
      lastSeenAt: profiles.lastSeenAt,
      role: tripMembers.role,
    })
    .from(tripMembers)
    .innerJoin(profiles, eq(profiles.id, tripMembers.profileId))
    .where(eq(tripMembers.tripId, trip.id));
  const title = 'Avni Guardian';
  await Promise.all(
    members.map((m) =>
      adapters().push.send(m.id, title, ev.travellerMessage ?? '', {
        guardianEventId: ev.id,
        kind: 'guardian',
        tripId: trip.id,
        // Time-critical changes push even at night; a rain idea waits for the morning (quiet hours).
        severity,
      }),
    ),
  );
  const inTrip = tripTiming(trip, now).phase === 'in_trip';
  const lead = members.find((m) => m.role === 'lead');
  if (lead?.phone && shouldSmsGuardian(lead.lastSeenAt, new Date(), inTrip)) {
    await adapters().sms.send(lead.phone, `Holiday Tribe: ${ev.travellerMessage}`.slice(0, 320), {
      ticketId: ev.ticketId ?? undefined,
    });
  }
  // Also in Avni chat, so the conversation knows what happened.
  await db.insert(messages).values({
    tripId: trip.id,
    sender: 'avni',
    body: ev.travellerMessage ?? '',
    uiCards: card ? [card] : null,
  });
  await track(db, 'guardian_event', { kind: ev.kind, action_status: ev.actionStatus }, { tripId: trip.id });
}

async function record(
  db: Db,
  trip: Trip,
  now: Date,
  d: GuardianDecision,
  input: {
    bookingId: string;
    key: string;
    data: Record<string, unknown>;
    card?: UiCard;
    ticketText?: string;
  },
) {
  let ticketId: string | null = null;
  if (d.action.type === 'ticket') {
    const { ticket } = await createTicket(db, {
      trip,
      profileId: trip.leadTravellerId,
      severity: d.action.severity,
      topic: d.kind === 'driver_late' ? 'transfer' : 'flight',
      channel: 'guardian',
      text: input.ticketText ?? `Avni Guardian: ${d.whatHappened}`,
      bookingId: input.bookingId,
      needsHuman: true,
      firstSender: 'system',
      aiSummary: `Guardian detected: ${d.whatHappened} Traveller told: "${d.travellerMessage}"`,
    });
    ticketId = ticket.id;
  }
  const [ev] = await db
    .insert(guardianEvents)
    .values({
      tripId: trip.id,
      bookingId: input.bookingId,
      kind: d.kind,
      detectedAt: now,
      data: { ...input.data, key: input.key, whatHappened: d.whatHappened, whatYouDo: d.whatYouDo },
      actionTaken: d.actionTaken,
      actionStatus: d.actionStatus,
      travellerMessage: d.travellerMessage,
      ticketId,
    })
    .returning();
  const severity =
    d.action.type === 'ticket' ? d.action.severity : d.kind === 'rain_forecast' ? 'SEV3' : 'SEV2';
  await deliver(db, trip, now, ev!, input.card, severity);
  return ev!;
}

async function checkFlights(db: Db, trip: Trip, now: Date, rows: Booking[], opts: RunOptions) {
  const out: GEvent[] = [];
  const flights = rows.filter(
    (b) => b.type === 'flight' && b.status !== 'cancelled' && (!opts.bookingId || b.id === opts.bookingId),
  );
  for (const f of flights) {
    const d0 = det(f);
    const info = {
      id: f.id,
      flightNo: String(d0.flightNo ?? ''),
      direction: String(d0.direction ?? 'outbound'),
      departAt: f.startAt,
      arriveAt: f.endAt,
    };
    if (!info.flightNo || !(opts.force || shouldWatchFlight(info, now))) continue;
    const status = await adapters().flights.getStatus(
      info.flightNo,
      localDateString(f.startAt, trip.timezone),
    );
    const transfer =
      rows.find(
        (t) => t.type === 'transfer' && det(t).linkedFlightBookingId === f.id && t.status !== 'cancelled',
      ) ?? null;
    const hotel =
      info.direction === 'return'
        ? null
        : (rows.find((h) => h.type === 'hotel' && h.startAt.getTime() >= (f.endAt ?? f.startAt).getTime()) ??
          null);
    const decision = evaluateFlight(
      info,
      status,
      transfer ? { id: transfer.id, title: transfer.title, startAt: originalStart(transfer) } : null,
      { timezone: trip.timezone, hotelName: hotel?.title.split(',')[0] ?? null },
    );
    if (!decision) continue;
    const key = `${f.id}:${status.status}:${status.delayMinutes}`;
    if (await alreadyLogged(db, trip.id, decision.kind, key)) continue;

    let card: UiCard | undefined;
    if (decision.action.type === 'retime_transfer' && transfer) {
      const a = decision.action;
      const shift = a.newStartAt.getTime() - transfer.startAt.getTime();
      await db
        .update(bookings)
        .set({
          startAt: a.newStartAt,
          endAt: transfer.endAt ? new Date(transfer.endAt.getTime() + shift) : null,
          details: {
            ...det(transfer),
            pickupAt: a.newStartAt.toISOString(),
            guardian: {
              originalStartAt: a.previousStartAt.toISOString(),
              reason: `${info.flightNo} delayed`,
            },
          },
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, transfer.id));
      // Never say "done" until the supplier side has been told.
      await adapters().suppliers.notify(transfer.id, `Pickup moved: ${decision.actionTaken}`);
      if (hotel) await adapters().suppliers.notify(hotel.id, `Late arrival: ${decision.whatHappened}`);
      await db
        .update(trips)
        .set({ offlinePackVersion: sql`${trips.offlinePackVersion} + 1`, updatedAt: new Date() })
        .where(eq(trips.id, trip.id));
      card = {
        type: 'booking_card',
        bookingId: transfer.id,
        title: transfer.title,
        startAt: a.newStartAt.toISOString(),
        status: 'changed',
      };
    }
    out.push(
      await record(db, trip, now, decision, {
        bookingId: decision.action.type === 'retime_transfer' ? transfer!.id : f.id,
        key,
        card,
        data: {
          flightBookingId: f.id,
          flightNo: info.flightNo,
          status: status.status,
          delayMinutes: status.delayMinutes,
          source: status.source,
          ...(decision.action.type === 'retime_transfer'
            ? {
                transferId: decision.action.transferId,
                newStartAt: decision.action.newStartAt.toISOString(),
                previousStartAt: decision.action.previousStartAt.toISOString(),
              }
            : {}),
        },
      }),
    );
  }
  return out;
}

async function checkDrivers(db: Db, trip: Trip, now: Date, rows: Booking[], opts: RunOptions) {
  const out: GEvent[] = [];
  for (const t of rows.filter((b) => b.type === 'transfer' && b.status !== 'cancelled')) {
    if (opts.bookingId && opts.bookingId !== t.id) continue;
    const at = opts.force ? new Date(t.startAt.getTime() - 15 * 60_000) : now;
    if (!shouldCheckDriver(t.startAt, at)) continue;
    const status = await adapters().suppliers.driverStatus(t.id);
    const decision = evaluateDriver(
      {
        id: t.id,
        title: t.title,
        startAt: t.startAt,
        atAirport: /airport|bandara/i.test(`${t.locationName} ${t.title}`),
      },
      status,
      at,
      trip.timezone,
    );
    if (!decision) continue;
    const key = `${t.id}:${t.startAt.toISOString()}`;
    if (await alreadyLogged(db, trip.id, 'driver_late', key)) continue;
    out.push(
      await record(db, trip, now, decision, {
        bookingId: t.id,
        key,
        ticketText: `Avni Guardian: driver not checked in for ${t.title}.`,
        data: {
          bookingId: t.id,
          checkedIn: status.checkedIn,
          etaMinutes: status.etaMinutes,
          driverName: status.driverName,
        },
      }),
    );
  }
  return out;
}

async function checkRain(db: Db, trip: Trip, now: Date, rows: Booking[], opts: RunOptions) {
  const out: GEvent[] = [];
  if (!opts.force && !shouldCheckRain(now, trip.timezone)) return out;
  const tomorrow = addDaysToDateString(localDateString(now, trip.timezone), 1);
  const acts = rows.filter(
    (b) =>
      b.type === 'activity' &&
      b.status !== 'cancelled' &&
      det(b).outdoor === true &&
      (opts.bookingId ? b.id === opts.bookingId : localDateString(b.startAt, trip.timezone) === tomorrow),
  );
  for (const a of acts) {
    const date = localDateString(a.startAt, trip.timezone);
    const override = (det(a).mock as { rainProbability?: number } | undefined)?.rainProbability;
    const rain =
      override ??
      (a.lat != null && a.lng != null
        ? (await adapters().weather.getDaily(a.lat, a.lng, date)).rainProbabilityMax
        : 0);
    const addons = await db
      .select()
      .from(addonCatalog)
      .where(
        inArray(addonCatalog.destinationCity, trip.destinationCities.length ? trip.destinationCities : ['-']),
      );
    const swap = addons.find((x) => x.tags.includes('rain_ok') && !x.tags.includes('pre_trip')) ?? null;
    const decision = evaluateRain({ id: a.id, title: a.title, outdoor: true }, rain, swap);
    if (!decision) continue;
    const key = `${a.id}:${date}`;
    if (await alreadyLogged(db, trip.id, 'rain_forecast', key)) continue;
    const time = a.startAt.toISOString();
    const card: UiCard = {
      type: 'confirm_card',
      title: 'Rain likely tomorrow',
      body: decision.travellerMessage,
      action: swap
        ? {
            label: `Swap to ${swap.title}`,
            kind: 'request_edit',
            payload: {
              kind: 'add_activity',
              payload: { addonId: swap.id, swapFor: a.id, date, startAt: time },
            },
          }
        : { label: 'Talk to Avni', kind: 'open_url', payload: { path: '/avni' } },
    };
    out.push(
      await record(db, trip, now, decision, {
        bookingId: a.id,
        key,
        card,
        data: {
          bookingId: a.id,
          date,
          rainProbability: rain,
          swapAddonId: swap?.id ?? null,
          swapTitle: swap?.title ?? null,
        },
      }),
    );
  }
  return out;
}

/** Run Guardian for one trip. Returns the new events. */
export async function runGuardianForTrip(db: Db, trip: Trip, opts: RunOptions = {}) {
  const now = await tripNow(db, trip.id);
  const rows = await db.select().from(bookings).where(eq(bookings.tripId, trip.id)).orderBy(bookings.startAt);
  const checks = opts.checks ?? ['flights', 'drivers', 'rain'];
  const events: GEvent[] = [];
  if (checks.includes('flights')) events.push(...(await checkFlights(db, trip, now, rows, opts)));
  if (checks.includes('drivers')) events.push(...(await checkDrivers(db, trip, now, rows, opts)));
  if (checks.includes('rain')) events.push(...(await checkRain(db, trip, now, rows, opts)));
  return events;
}

/** Cron: every trip that is in progress or starts within 2 days. */
export async function runGuardian(db: Db) {
  const all = await db.select().from(trips);
  let count = 0;
  for (const trip of all) {
    const now = await tripNow(db, trip.id);
    const t = tripTiming(trip, now);
    if (t.phase === 'post_trip' || (t.phase === 'pre_trip' && t.daysUntilStart > 2)) continue;
    try {
      count += (await runGuardianForTrip(db, trip)).length;
    } catch (err) {
      console.warn('[guardian] trip failed', trip.code, (err as Error).message);
    }
  }
  return { events: count };
}

/** An open (unresolved) Guardian issue on this trip in the last 6 h — triage boosts to SEV2. */
export async function hasOpenGuardianEvent(db: Db, tripId: string) {
  const rows = await db
    .select({ id: guardianEvents.id })
    .from(guardianEvents)
    .where(
      and(
        eq(guardianEvents.tripId, tripId),
        inArray(guardianEvents.actionStatus, ['escalated', 'needs_traveller']),
        gte(guardianEvents.detectedAt, new Date(Date.now() - 6 * 3600_000)),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * "We took a taxi" / "found the driver" after a driver_late event: cancel pending actions and open a
 * SEV3 refund check. Returns the reply, or null when it doesn't apply.
 */
export async function handleTravellerFixedIt(db: Db, trip: Trip, profileId: string, text: string) {
  if (!travellerFixedIt(text)) return null;
  const [ev] = await db
    .select()
    .from(guardianEvents)
    .where(
      and(
        eq(guardianEvents.tripId, trip.id),
        eq(guardianEvents.kind, 'driver_late'),
        gte(guardianEvents.detectedAt, new Date((await tripNow(db, trip.id)).getTime() - 3 * 3600_000)),
      ),
    )
    .orderBy(desc(guardianEvents.detectedAt))
    .limit(1);
  if (!ev || (ev.data as { travellerFixed?: boolean }).travellerFixed) return null;
  await db
    .update(guardianEvents)
    .set({ data: { ...ev.data, travellerFixed: true, pendingCancelled: true }, updatedAt: new Date() })
    .where(eq(guardianEvents.id, ev.id));
  if (ev.ticketId) {
    // The urgent ticket is no longer urgent: it becomes a refund check.
    await db
      .update(tickets)
      .set({
        severity: 'SEV3',
        topic: 'refund_check',
        aiSummary: `Traveller sorted it themselves ("${text.slice(0, 80)}"). Check the taxi receipt and refund.`,
        updatedAt: new Date(),
      })
      .where(eq(tickets.id, ev.ticketId));
  } else {
    await createTicket(db, {
      trip,
      profileId,
      severity: 'SEV3',
      topic: 'refund_check',
      channel: 'guardian',
      text: `Refund check: traveller says "${text.slice(0, 120)}"`,
      needsHuman: true,
      firstSender: 'system',
    });
  }
  await track(db, 'guardian_traveller_fixed', {}, { profileId, tripId: trip.id });
  return FIXED_IT_REPLY;
}

// ───────────────────────── ops simulator ─────────────────────────

export const SIM_ACTIONS = [
  'delay_arrival',
  'cancel_return',
  'driver_not_checked_in',
  'rain_tomorrow',
  'run',
  'reset',
] as const;
export type SimAction = (typeof SIM_ACTIONS)[number];

export async function simulate(db: Db, trip: Trip, action: SimAction, minutes = 130) {
  const rows = await db.select().from(bookings).where(eq(bookings.tripId, trip.id)).orderBy(bookings.startAt);
  const flights = rows.filter((b) => b.type === 'flight');
  const outbound = flights.find((f) => det(f).direction !== 'return');
  const ret = flights.find((f) => det(f).direction === 'return');
  const setFlight = async (f: Booking, status: 'delayed' | 'cancelled', delay: number) => {
    const date = localDateString(f.startAt, trip.timezone);
    await db
      .insert(mockFlightStatus)
      .values({ flightNo: String(det(f).flightNo), date, status, delayMinutes: delay })
      .onConflictDoUpdate({
        target: [mockFlightStatus.flightNo, mockFlightStatus.date],
        set: { status, delayMinutes: delay, updatedAt: new Date() },
      });
  };
  switch (action) {
    case 'delay_arrival':
      if (!outbound) return { events: [] };
      await setFlight(outbound, 'delayed', minutes);
      return {
        events: await runGuardianForTrip(db, trip, {
          force: true,
          checks: ['flights'],
          bookingId: outbound.id,
        }),
      };
    case 'cancel_return':
      if (!ret) return { events: [] };
      await setFlight(ret, 'cancelled', 0);
      return {
        events: await runGuardianForTrip(db, trip, { force: true, checks: ['flights'], bookingId: ret.id }),
      };
    case 'driver_not_checked_in': {
      const now = await tripNow(db, trip.id);
      const t =
        rows.find((b) => b.type === 'transfer' && b.startAt.getTime() >= now.getTime() - 3600_000) ??
        rows.find((b) => b.type === 'transfer');
      if (!t) return { events: [] };
      await db
        .update(bookings)
        .set({
          details: {
            ...det(t),
            mockBeforeSim: det(t).mockBeforeSim ?? det(t).mock ?? null,
            mock: { ...((det(t).mock as object) ?? {}), checkedIn: false, etaMinutes: 25 },
          },
        })
        .where(eq(bookings.id, t.id));
      return {
        events: await runGuardianForTrip(db, trip, { force: true, checks: ['drivers'], bookingId: t.id }),
      };
    }
    case 'rain_tomorrow': {
      const now = await tripNow(db, trip.id);
      const a =
        rows.find(
          (b) =>
            b.type === 'activity' &&
            det(b).outdoor === true &&
            b.status !== 'cancelled' &&
            b.startAt.getTime() > now.getTime(),
        ) ?? rows.find((b) => b.type === 'activity' && det(b).outdoor === true && b.status !== 'cancelled');
      if (!a) return { events: [] };
      await db
        .update(bookings)
        .set({ details: { ...det(a), mock: { ...((det(a).mock as object) ?? {}), rainProbability: 85 } } })
        .where(eq(bookings.id, a.id));
      return {
        events: await runGuardianForTrip(db, trip, { force: true, checks: ['rain'], bookingId: a.id }),
      };
    }
    case 'run':
      return { events: await runGuardianForTrip(db, trip) };
    case 'reset':
      await resetGuardian(db, trip, rows);
      return { events: [] };
  }
}

/** Undo the simulator: restore re-timed transfers, clear mock statuses/overrides and Guardian events. */
export async function resetGuardian(db: Db, trip: Trip, rows?: Booking[]) {
  rows ??= await db.select().from(bookings).where(eq(bookings.tripId, trip.id));
  for (const b of rows) {
    const d = { ...det(b) };
    const g = d.guardian as { originalStartAt?: string } | undefined;
    const set: Partial<Booking> = {};
    if (g?.originalStartAt) {
      const orig = new Date(g.originalStartAt);
      set.startAt = orig;
      if (b.endAt) set.endAt = new Date(b.endAt.getTime() - (b.startAt.getTime() - orig.getTime()));
      if (d.pickupAt) d.pickupAt = orig.toISOString();
      delete d.guardian;
    }
    const mock = d.mock as { rainProbability?: number } | undefined;
    if (mock?.rainProbability != null) delete mock.rainProbability;
    if ('mockBeforeSim' in d) {
      d.mock = d.mockBeforeSim ?? undefined;
      delete d.mockBeforeSim;
    }
    await db
      .update(bookings)
      .set({ ...set, details: d, updatedAt: new Date() })
      .where(eq(bookings.id, b.id));
  }
  const flights = rows.filter((b) => b.type === 'flight');
  for (const f of flights) {
    await db
      .update(mockFlightStatus)
      .set({ status: 'scheduled', delayMinutes: 0, updatedAt: new Date() })
      .where(
        and(
          eq(mockFlightStatus.flightNo, String(det(f).flightNo)),
          eq(mockFlightStatus.date, localDateString(f.startAt, trip.timezone)),
        ),
      );
  }
  await db.delete(guardianEvents).where(eq(guardianEvents.tripId, trip.id));
}
