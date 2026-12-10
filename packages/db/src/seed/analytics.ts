/**
 * Analytics seed (BUILD_SPEC §5): ~120 past trips with tickets, feedback, edits, nudges, Guardian
 * events, referrals and events for the KPI dashboard. Labelled "Demo data": trip codes start with
 * `HT-DEMO-`, lead phones with `+9199000`. Deterministic (seeded PRNG) and idempotent.
 */
import { inArray, like, or } from 'drizzle-orm';
import { addDaysToDateString, localDateString, zonedToUtc } from '@ht/shared';
import type { DbHandle } from '../client';
import * as s from '../schema';
import { sid } from './util';

export const DEMO_TRIP_PREFIX = 'HT-DEMO-';
export const DEMO_PHONE_PREFIX = '+9199000';

const DESTS = [
  { country: 'Indonesia', cities: ['Ubud', 'Seminyak'], tz: 'Asia/Makassar', w: 30 },
  { country: 'Thailand', cities: ['Bangkok', 'Phuket'], tz: 'Asia/Bangkok', w: 25 },
  { country: 'United Arab Emirates', cities: ['Dubai'], tz: 'Asia/Dubai', w: 20 },
  { country: 'Singapore', cities: ['Singapore'], tz: 'Asia/Singapore', w: 12 },
  { country: 'Vietnam', cities: ['Hanoi', 'Hoi An'], tz: 'Asia/Ho_Chi_Minh', w: 8 },
  { country: 'Maldives', cities: ['Malé'], tz: 'Indian/Maldives', w: 5 },
];
const FIRST = [
  'Aditi',
  'Rahul',
  'Sneha',
  'Vikram',
  'Pooja',
  'Karan',
  'Neha',
  'Amit',
  'Ritu',
  'Sanjay',
  'Divya',
  'Manish',
  'Anjali',
  'Rohan',
  'Kavya',
  'Nikhil',
];
const LAST = [
  'Gupta',
  'Iyer',
  'Reddy',
  'Mehta',
  'Kapoor',
  'Joshi',
  'Menon',
  'Bose',
  'Patel',
  'Rao',
  'Malhotra',
  'Pillai',
];

/** mulberry32: small deterministic PRNG. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface AnalyticsSeedResult {
  trips: number;
  tickets: number;
  feedback: number;
  events: number;
}

export async function clearAnalyticsSeed(handle: DbHandle) {
  const { db } = handle;
  const demoTrips = await db
    .select({ id: s.trips.id })
    .from(s.trips)
    .where(like(s.trips.code, `${DEMO_TRIP_PREFIX}%`));
  const demoProfiles = await db
    .select({ id: s.profiles.id })
    .from(s.profiles)
    .where(like(s.profiles.phone, `${DEMO_PHONE_PREFIX}%`));
  const tripIds = demoTrips.map((t) => t.id);
  const profileIds = demoProfiles.map((p) => p.id);
  if (tripIds.length) await db.delete(s.analyticsEvents).where(inArray(s.analyticsEvents.tripId, tripIds));
  if (profileIds.length) {
    await db
      .delete(s.referrals)
      .where(
        or(
          inArray(s.referrals.referrerId, profileIds),
          like(s.referrals.inviteePhone, `${DEMO_PHONE_PREFIX}%`),
        ),
      );
    await db.delete(s.analyticsEvents).where(inArray(s.analyticsEvents.profileId, profileIds));
  }
  if (tripIds.length) await db.delete(s.trips).where(inArray(s.trips.id, tripIds)); // cascades
  if (profileIds.length) {
    await db.delete(s.notificationsLog).where(inArray(s.notificationsLog.profileId, profileIds));
    await db.delete(s.profiles).where(inArray(s.profiles.id, profileIds));
  }
}

export async function seedAnalytics(
  handle: DbHandle,
  opts: { now?: Date; trips?: number } = {},
): Promise<AnalyticsSeedResult> {
  const now = opts.now ?? new Date();
  const n = opts.trips ?? 120;
  const r = rng(20241224);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const between = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const chance = (p: number) => r() < p;
  const weighted = () => {
    const total = DESTS.reduce((a, d) => a + d.w, 0);
    let x = r() * total;
    for (const d of DESTS) if ((x -= d.w) < 0) return d;
    return DESTS[0]!;
  };

  await clearAnalyticsSeed(handle);
  const { db } = handle;
  const today = localDateString(now, 'Asia/Kolkata');

  // Leads: ~100 people; ~1 in 6 trips is a repeat customer.
  const leads = Array.from({ length: Math.round(n * 0.84) }, (_, i) => ({
    id: sid(`demo-profile:${i}`),
    fullName: `${pick(FIRST)} ${pick(LAST)}`,
    phone: `${DEMO_PHONE_PREFIX}${String(10000 + i).slice(-5)}`,
    role: 'traveller' as const,
    referralCode: `DEMO${String(1000 + i)}`,
    onboardedAt: now,
  }));
  await db.insert(s.profiles).values(leads);

  const trips: (typeof s.trips.$inferInsert)[] = [];
  const tickets: (typeof s.tickets.$inferInsert)[] = [];
  const feedback: (typeof s.feedback.$inferInsert)[] = [];
  const nudges: (typeof s.nudges.$inferInsert)[] = [];
  const edits: (typeof s.edits.$inferInsert)[] = [];
  const guardian: (typeof s.guardianEvents.$inferInsert)[] = [];
  const events: (typeof s.analyticsEvents.$inferInsert)[] = [];
  const referrals: (typeof s.referrals.$inferInsert)[] = [];
  const leadByTrip: string[] = [];

  for (let i = 0; i < n; i++) {
    const d = weighted();
    // End dates spread over the last ~6 months; a few trips are still running.
    const endOffset = i < 6 ? between(0, 4) : -between(1, 180);
    const nights = between(4, 8);
    const endDate = addDaysToDateString(today, endOffset);
    const startDate = addDaysToDateString(endDate, -nights);
    const completed = endOffset < 0;
    const lead = i < leads.length ? leads[i]! : pick(leads.slice(0, leads.length - 10));
    const id = sid(`demo-trip:${i}`);
    const at = (day: number, hour: number) =>
      zonedToUtc(
        `${addDaysToDateString(startDate, day)}T${String(hour).padStart(2, '0')}:${String(between(0, 59)).padStart(2, '0')}:00`,
        d.tz,
      );
    leadByTrip.push(lead.id);
    trips.push({
      id,
      code: `${DEMO_TRIP_PREFIX}${String(i + 1).padStart(4, '0')}`,
      title: `${d.cities[0]} ${pick(['Family Holiday', 'Getaway', 'Escape', 'Break'])}`,
      destinationCountry: d.country,
      destinationCities: d.cities,
      startDate,
      endDate,
      leadTravellerId: lead.id,
      totalPricePaise: between(150_000, 600_000) * 100,
      timezone: d.tz,
      status: completed ? 'completed' : 'in_progress',
      visaStatus: 'approved',
      hasKids: chance(0.55),
      hasElders: chance(0.35),
      occasion: chance(0.15) ? 'anniversary' : null,
    });

    // Support tickets.
    let breachedUrgent = false;
    const ticketCount = pick([0, 0, 1, 1, 1, 2, 2, 3]);
    for (let k = 0; k < ticketCount; k++) {
      const x = r();
      const severity = x < 0.12 ? 'SEV1' : x < 0.35 ? 'SEV2' : 'SEV3';
      const human = severity !== 'SEV3' || chance(0.55);
      const created = at(between(0, nights), between(7, 23));
      const reply =
        severity === 'SEV1' ? between(18, 95) : severity === 'SEV2' ? between(60, 900) : between(600, 9000);
      const slaSec = severity === 'SEV1' ? 60 : severity === 'SEV2' ? 600 : 7200;
      const breached = human && reply > slaSec;
      if (breached && severity !== 'SEV3') breachedUrgent = true;
      tickets.push({
        tripId: id,
        openedBy: lead.id,
        severity,
        topic: pick(['transfer', 'hotel', 'flight', 'food', 'payment', 'activity']),
        channel: chance(0.08) ? 'sms' : 'app',
        status: 'resolved',
        firstHumanReplyAt: human ? new Date(created.getTime() + reply * 1000) : null,
        resolvedAt: new Date(created.getTime() + (reply + between(300, 7200)) * 1000),
        slaDueAt: human ? new Date(created.getTime() + slaSec * 1000) : null,
        slaBreached: breached,
        createdAt: created,
        updatedAt: created,
      });
      if (human)
        events.push({
          name: 'human_first_reply',
          tripId: id,
          profileId: lead.id,
          props: { severity, seconds: reply },
          createdAt: new Date(created.getTime() + reply * 1000),
        });
    }

    // Feedback asks + answers (per service) and the trip rating.
    const asked = between(2, 5);
    const answered = Math.min(asked, between(1, asked));
    for (let k = 0; k < asked; k++)
      nudges.push({
        tripId: id,
        profileId: lead.id,
        kind: 'feedback',
        phase: 'in_trip',
        payload: { key: `demo:${k}`, stage: 'full', title: 'Demo service' },
        actedAt: k < answered ? at(Math.min(k + 1, nights), 20) : null,
        createdAt: at(Math.min(k + 1, nights), 19),
      });
    for (let k = 0; k < answered; k++) {
      const rating = chance(0.1) ? between(1, 2) : chance(0.2) ? 3 : between(4, 5);
      feedback.push({
        tripId: id,
        profileId: lead.id,
        stage: 'full',
        rating,
        tags:
          rating >= 4
            ? [pick(['Great guide', 'On time', 'Helpful staff', 'Great for kids'])]
            : [pick(['Late pickup', 'Crowded', 'Noisy'])],
        sentiment: rating >= 4 ? 'pos' : rating <= 2 ? 'neg' : 'neu',
        createdAt: at(Math.min(k + 1, nights), 20),
      });
    }
    if (completed && chance(0.82)) {
      const rating = breachedUrgent ? pick([2, 3, 3, 4]) : pick([3, 4, 4, 5, 5, 5, 5]);
      feedback.push({
        tripId: id,
        profileId: lead.id,
        stage: 'trip',
        rating,
        tags: [],
        sentiment: rating >= 4 ? 'pos' : 'neu',
        createdAt: zonedToUtc(`${addDaysToDateString(endDate, 1)}T10:00:00`, d.tz),
      });
    }

    // Attach revenue: confirmed self-serve edits and add-ons.
    for (let k = 0, m = chance(0.45) ? between(1, 2) : 0; k < m; k++) {
      const kind = pick([
        'add_activity',
        'add_activity',
        'extra_night',
        'room_upgrade',
        'pickup_time',
      ] as const);
      const diff = kind === 'pickup_time' ? 0 : between(25, 160) * 10_000;
      edits.push({
        tripId: id,
        requestedBy: lead.id,
        kind,
        mode: 'self_serve',
        status: 'confirmed',
        oldPricePaise: 0,
        newPricePaise: diff,
        diffPaise: diff,
        payload: { item: 'Demo add-on' },
        createdAt: at(between(0, nights), 15),
      });
    }

    // Add-on suggestions: shown / dismissed / acted.
    for (let k = 0, m = between(1, Math.min(4, nights)); k < m; k++) {
      const dismissed = chance(0.38);
      nudges.push({
        tripId: id,
        profileId: lead.id,
        kind: 'addon',
        phase: 'in_trip',
        payload: { title: 'Demo suggestion', category: pick(['spa', 'food', 'water', 'adventure']) },
        shownAt: at(k, 10),
        dismissedAt: dismissed ? at(k, 11) : null,
        actedAt: !dismissed && chance(0.3) ? at(k, 11) : null,
        createdAt: at(k, 10),
      });
    }

    // Guardian.
    if (chance(0.32)) {
      const kind = pick(['flight_delayed', 'flight_delayed', 'driver_late', 'rain_forecast'] as const);
      const saved = chance(0.78);
      guardian.push({
        tripId: id,
        kind,
        detectedAt: at(0, 2),
        actionStatus: saved ? 'auto_done' : kind === 'rain_forecast' ? 'needs_traveller' : 'escalated',
        actionTaken: saved ? 'Handled automatically (demo data)' : null,
        travellerMessage: 'Demo data',
        data: { demo: true },
      });
    }

    // App events.
    if (chance(0.9))
      events.push({ name: 'app_opened', tripId: id, profileId: lead.id, createdAt: at(-10, 12) });
    if (chance(0.74))
      events.push({ name: 'offline_pack_downloaded', tripId: id, profileId: lead.id, createdAt: at(-2, 21) });
    for (let k = 0, m = between(2, 18); k < m; k++)
      events.push({
        name: 'llm_tokens',
        tripId: id,
        profileId: lead.id,
        props: { model: 'gemini-3.8-flash', input: between(1800, 5200), output: between(120, 600) },
        createdAt: at(between(0, nights), between(8, 22)),
      });
  }

  // Referrals: some leads came via a friend (referred share); converted ones are rewarded.
  for (let i = 0; i < n; i++) {
    if (!chance(0.13) || i < 10) continue;
    const invitee = leads.find((l) => l.id === leadByTrip[i]);
    const referrer = leads[between(0, Math.max(0, i - 5))];
    if (!invitee || !referrer || referrer.id === invitee.id) continue;
    referrals.push({
      referrerId: referrer.id,
      code: referrer.referralCode,
      inviteePhone: invitee.phone,
      status: 'rewarded',
      triggerMoment: 'demo',
      rewardPaise: 150_000,
    });
  }

  const chunks = async <T>(rows: T[], insert: (c: T[]) => Promise<unknown>) => {
    for (let i = 0; i < rows.length; i += 200) await insert(rows.slice(i, i + 200));
  };
  await chunks(trips, (c) => db.insert(s.trips).values(c));
  await db.insert(s.tripMembers).values(
    trips.map((t, i) => ({
      tripId: t.id!,
      profileId: leadByTrip[i]!,
      name: leads.find((l) => l.id === leadByTrip[i])!.fullName,
      role: 'lead' as const,
      joinedAt: now,
    })),
  );
  await chunks(tickets, (c) => db.insert(s.tickets).values(c));
  await chunks(feedback, (c) => db.insert(s.feedback).values(c));
  await chunks(nudges, (c) => db.insert(s.nudges).values(c));
  await chunks(edits, (c) => db.insert(s.edits).values(c));
  await chunks(guardian, (c) => db.insert(s.guardianEvents).values(c));
  await chunks(events, (c) => db.insert(s.analyticsEvents).values(c));
  if (referrals.length) await db.insert(s.referrals).values(referrals);
  return { trips: trips.length, tickets: tickets.length, feedback: feedback.length, events: events.length };
}
