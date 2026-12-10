import { and, eq, sql } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  feedback,
  notificationsLog,
  nudges,
  profiles,
  referrals,
  supplierItems,
  tickets,
  trips,
} from '@ht/db';
import { PERSONAS, sid, TRIP_IDS } from '@ht/db/seed';
import { POST as fix } from '@/app/api/feedback/[id]/fix/route';
import { POST as postFeedback } from '@/app/api/feedback/route';
import { POST as dismiss } from '@/app/api/nudges/[id]/dismiss/route';
import { POST as markBooked } from '@/app/api/ops/referrals/[id]/booked/route';
import { GET as reviewCardRoute } from '@/app/api/ops/reviews/[id]/route';
import { GET as reviewsRoute } from '@/app/api/ops/reviews/route';
import { POST as feedbackRun } from '@/app/api/ops/trips/[id]/feedback-run/route';
import { POST as landing } from '@/app/api/r/[code]/route';
import { GET as me } from '@/app/api/referrals/me/route';
import { GET as cronScoring } from '@/app/api/cron/scoring/route';
import { GET as home } from '@/app/api/trips/[id]/home/route';
import { GET as prompts } from '@/app/api/trips/[id]/feedback-prompts/route';
import { getDb, getDbHandle } from '@/lib/db';
import { env } from '@/lib/env';
import { setDemoClock } from '@/lib/services/demoClock';
import { selectNudge } from '@/lib/services/nudges';
import { ctx, loginAs, req } from './helpers';

let priya: string, rohit: string, ops: string;
const bk = (k: string) => sid(`booking:${k}`);
const BALI = TRIP_IDS.bali;

async function clock(target: { preset?: 'day3-1400' | 'after-return' | 'day-14'; at?: string }) {
  const db = await getDb();
  const [trip] = await db.select().from(trips).where(eq(trips.id, BALI));
  await setDemoClock(db, trip!, target);
  return trip!;
}
const rate = (body: Record<string, unknown>, token = priya) =>
  postFeedback(
    req('/api/feedback', { token, body: { tripId: BALI, stage: 'full', tags: [], ...body } }),
    undefined,
  );
const getHome = async (token = priya) =>
  (await home(req(`/api/trips/${BALI}/home`, { token }), ctx({ id: BALI }))).json();
const baliTrip = async () => (await (await getDb()).select().from(trips).where(eq(trips.id, BALI)))[0]!;

beforeAll(async () => {
  await getDbHandle();
  [priya, rohit, ops] = await Promise.all([loginAs('priya'), loginAs('rohit'), loginAs('ops')]);
});

beforeEach(async () => {
  const db = await getDb();
  await db
    .update(tickets)
    .set({ status: 'resolved', resolvedAt: new Date(), createdAt: sql`now() - interval '3 days'` });
  await db.delete(feedback).where(eq(feedback.tripId, BALI));
  await db.delete(nudges).where(eq(nudges.tripId, BALI));
  await clock({ preset: 'day3-1400' });
});

describe('feedback + scoring', () => {
  it('a 5★ activity rating recomputes the supplier score and tags', async () => {
    const db = await getDb();
    const [before] = await db
      .select()
      .from(supplierItems)
      .where(eq(supplierItems.id, sid('si-kecak')));
    const res = await rate({
      bookingId: bk('bali-act-kecak'),
      rating: 5,
      tags: ['Great guide'],
      comment: 'Kids loved it',
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ recovery: false, peak: true });
    const [after] = await db
      .select()
      .from(supplierItems)
      .where(eq(supplierItems.id, sid('si-kecak')));
    expect(after!.reviewCount).toBe(before!.reviewCount + 1);
    expect(after!.bayesScore).not.toBeNull();
    expect(after!.topTags.find((t) => t.tag === 'Great guide')?.count).toBeGreaterThanOrEqual(1);
    const [f] = await db
      .select()
      .from(feedback)
      .where(eq(feedback.bookingId, bk('bali-act-kecak')));
    expect(f!.aiTags).toContain('Great for kids'); // mock keyword tagging
    expect(f!.sentiment).toBe('pos');
  });

  it('low rating opens a SEV3 ticket linked to the feedback (once)', async () => {
    const res = await rate({
      bookingId: bk('bali-transfer-arrival'),
      stage: 'quick',
      rating: 2,
      tags: ['Late pickup'],
    });
    const body = await res.json();
    expect(body.recovery).toBe(true);
    const r1 = await fix(
      req(`/api/feedback/${body.id}/fix`, { token: priya, body: {} }),
      ctx({ id: body.id }),
    );
    expect(r1.status).toBe(200);
    const t = await r1.json();
    expect(t.severity).toBe('SEV3');
    const r2 = await fix(
      req(`/api/feedback/${body.id}/fix`, { token: priya, body: {} }),
      ctx({ id: body.id }),
    );
    expect((await r2.json()).ticketId).toBe(t.ticketId);
    const db = await getDb();
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, t.ticketId));
    expect(ticket).toMatchObject({ channel: 'feedback', bookingId: bk('bali-transfer-arrival') });
    // Someone else cannot open a ticket on Priya's feedback.
    const r3 = await fix(
      req(`/api/feedback/${body.id}/fix`, { token: rohit, body: {} }),
      ctx({ id: body.id }),
    );
    expect(r3.status).toBe(404);
  });

  it('is idempotent on clientMessageId and validates input', async () => {
    const a = await (
      await rate({ bookingId: bk('bali-act-kecak'), rating: 4, clientMessageId: 'fb-dup-0001' })
    ).json();
    const b = await (
      await rate({ bookingId: bk('bali-act-kecak'), rating: 4, clientMessageId: 'fb-dup-0001' })
    ).json();
    expect(b).toMatchObject({ id: a.id, duplicate: true });
    expect((await rate({ rating: 6 })).status).toBe(400);
    expect((await rate({ bookingId: sid('booking:thai-hotel-phuket'), rating: 4 })).status).toBe(404);
  });

  it('ops reviews list + review card with "travellers like you"', async () => {
    await rate({ bookingId: bk('bali-act-kecak'), rating: 5, tags: ['Great guide'] });
    const list = await (await reviewsRoute(req('/api/ops/reviews', { token: ops }), undefined)).json();
    expect(list.items.length).toBeGreaterThan(5);
    expect(list.recent[0]).toMatchObject({ rating: 5, tripCode: 'HT-BALI-2412' });
    const card = await (
      await reviewCardRoute(
        req(`/api/ops/reviews/${sid('si-ubud-new-villa')}`, { token: ops }),
        ctx({ id: sid('si-ubud-new-villa') }),
      )
    ).json();
    expect(card).toMatchObject({ line: '5.0 ★ from 2 Holiday Tribe travellers', isNew: true });
    const kids = await (
      await reviewCardRoute(
        req(`/api/ops/reviews/${sid('si-kecak')}?segment=kids`, { token: ops }),
        ctx({ id: sid('si-kecak') }),
      )
    ).json();
    expect(kids).toMatchObject({ segment: 'kids', count: 1, line: '5.0 ★ from 1 Holiday Tribe traveller' });
    expect((await reviewsRoute(req('/api/ops/reviews', { token: priya }), undefined)).status).toBe(403);
  });

  it('scoring cron recomputes every item', async () => {
    const res = await cronScoring(
      req('/api/cron/scoring', { headers: { 'x-cron-secret': env().CRON_SECRET } }),
      undefined,
    );
    expect((await res.json()).items).toBeGreaterThan(5);
    const db = await getDb();
    const [villa] = await db
      .select()
      .from(supplierItems)
      .where(eq(supplierItems.id, sid('si-ubud-new-villa')));
    const [est] = await db
      .select()
      .from(supplierItems)
      .where(eq(supplierItems.id, sid('si-ubud-established')));
    // §12 example on real data: Ubud premium peers average 4.3 → new villa 4.42, established ≈ 4.58.
    expect(villa!.bayesScore).toBe(4.42);
    expect(est!.bayesScore).toBe(4.58);
    expect(villa!.bayesScore!).toBeLessThan(est!.bayesScore!);
  });
});

describe('feedback scheduler', () => {
  it('asks each traveller once a day, never during an open ticket', async () => {
    const run = () =>
      feedbackRun(req(`/api/ops/trips/${BALI}/feedback-run`, { token: ops, body: {} }), ctx({ id: BALI }));
    const db = await getDb();
    const [t] = await db
      .insert(tickets)
      .values({ tripId: BALI, severity: 'SEV3', topic: 'x', channel: 'app', status: 'open' })
      .returning();
    expect((await (await run()).json()).asked).toHaveLength(0);
    await db.update(tickets).set({ status: 'resolved' }).where(eq(tickets.id, t!.id));
    const first = (await (await run()).json()).asked;
    expect(first.length).toBeGreaterThanOrEqual(2); // Priya and Rohit
    expect((await (await run()).json()).asked).toHaveLength(0); // max one a day
    const p = await (
      await prompts(req(`/api/trips/${BALI}/feedback-prompts`, { token: priya }), ctx({ id: BALI }))
    ).json();
    expect(p.prompts).toHaveLength(1);
    expect((await getHome()).feedbackPrompt?.id).toBe(p.prompts[0].id);
    // Answering clears the prompt.
    const ask = p.prompts[0].payload;
    await rate({ bookingId: ask.bookingId, stage: ask.stage, rating: 4 });
    const p2 = await (
      await prompts(req(`/api/trips/${BALI}/feedback-prompts`, { token: priya }), ctx({ id: BALI }))
    ).json();
    expect(p2.prompts).toHaveLength(0);
  });

  it('quiet hours: routine pushes go to the inbox only at night', async () => {
    const trip = await baliTrip();
    const nightLocal = `${trip.startDate}T23:30:00`;
    const { zonedToUtc } = await import('@ht/shared');
    await clock({ at: zonedToUtc(nightLocal, trip.timezone).toISOString() });
    const db = await getDb();
    await feedbackRun(
      req(`/api/ops/trips/${BALI}/feedback-run`, { token: ops, body: {} }),
      ctx({ id: BALI }),
    );
    const logs = await db
      .select()
      .from(notificationsLog)
      .where(
        and(
          eq(notificationsLog.profileId, PERSONAS.priya.id),
          sql`${notificationsLog.data}->>'kind' = 'feedback'`,
        ),
      );
    const last = logs.sort((a, b) => +b.createdAt - +a.createdAt)[0];
    expect(last?.data).toMatchObject({ inboxOnly: true, quietHours: true });
  });
});

describe('nudges', () => {
  it('referral after a 5★ activity; never within 24 h of a SEV1/SEV2', async () => {
    const db = await getDb();
    await rate({ bookingId: bk('bali-act-kecak'), rating: 5 });
    const [t] = await db
      .insert(tickets)
      .values({ tripId: BALI, severity: 'SEV2', topic: 'x', channel: 'app', status: 'resolved' })
      .returning();
    expect((await getHome()).nudge?.kind).not.toBe('referral');
    await db.delete(nudges).where(eq(nudges.tripId, BALI));
    await db
      .update(tickets)
      .set({ createdAt: sql`now() - interval '25 hours'` })
      .where(eq(tickets.id, t!.id));
    const n = (await getHome()).nudge;
    expect(n).toMatchObject({ kind: 'referral', payload: { moment: 'trip_peak' } });
    // A low rating anywhere on the trip blocks referrals.
    await db.delete(nudges).where(eq(nudges.tripId, BALI));
    await rate({ bookingId: bk('bali-transfer-arrival'), stage: 'quick', rating: 1 });
    expect((await getHome()).nudge?.kind).not.toBe('referral');
  });

  it('one add-on suggestion a day; "Not for me" hides the category', async () => {
    const db = await getDb();
    const trip = await baliTrip();
    const a = await selectNudge(db, trip, PERSONAS.priya.id, { rainProbability: 85 });
    expect(a?.kind).toBe('addon');
    expect(a!.payload).toMatchObject({ reason: expect.any(String), request: { kind: 'add_activity' } });
    // Same card for the rest of the day.
    expect((await selectNudge(db, trip, PERSONAS.priya.id, { rainProbability: 85 }))?.id).toBe(a!.id);
    const r = await dismiss(
      req(`/api/nudges/${a!.id}/dismiss`, { token: priya, body: {} }),
      ctx({ id: a!.id }),
    );
    expect(r.status).toBe(200);
    expect(await selectNudge(db, trip, PERSONAS.priya.id, { rainProbability: 85 })).toBeNull();
    // Rohit can't dismiss Priya's card.
    const r2 = await dismiss(
      req(`/api/nudges/${a!.id}/dismiss`, { token: rohit, body: {} }),
      ctx({ id: a!.id }),
    );
    expect(r2.status).toBe(404);
    // Next day: the dismissed category scores −5 and is not shown again.
    const next = `${trip.startDate}`;
    const { addDaysToDateString, zonedToUtc } = await import('@ht/shared');
    await clock({ at: zonedToUtc(`${addDaysToDateString(next, 3)}T10:00:00`, trip.timezone).toISOString() });
    const b = await selectNudge(db, trip, PERSONAS.priya.id, { rainProbability: 85 });
    expect(b?.payload.category).not.toBe(a!.payload.category);
  });

  it('post-trip: referral first, then next-trip ideas', async () => {
    await clock({ preset: 'after-return' });
    const db = await getDb();
    const trip = await baliTrip();
    const first = await selectNudge(db, trip, PERSONAS.priya.id);
    expect(first?.kind).toBe('referral');
    await dismiss(
      req(`/api/nudges/${first!.id}/dismiss`, { token: priya, body: {} }),
      ctx({ id: first!.id }),
    );
    const second = await selectNudge(db, trip, PERSONAS.priya.id);
    expect(second?.kind).toBe('next_trip');
    expect((second!.payload.ideas as { name: string }[]).map((i) => i.name)).toEqual([
      'Phuket',
      'Maldives',
      'Langkawi',
    ]);
  });
});

describe('Travel Circle', () => {
  it('landing sign-up → ops marks booked → credit + push (once)', async () => {
    const db = await getDb();
    await db.delete(referrals);
    const [p0] = await db.select().from(profiles).where(eq(profiles.id, PERSONAS.priya.id));
    const sign = (phone: string) =>
      landing(req('/api/r/PRIYA1500', { body: { phone, name: 'Neha' } }), ctx({ code: 'PRIYA1500' }));
    const r = await sign('98200 12345');
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ referrerFirstName: 'Priya', duplicate: false });
    expect(await (await sign('+919820012345')).json()).toMatchObject({ duplicate: true });
    expect((await sign(PERSONAS.priya.phone)).status).toBe(400); // own invite
    expect(
      (await landing(req('/api/r/NOPE0000', { body: { phone: '9820012346' } }), ctx({ code: 'NOPE0000' })))
        .status,
    ).toBe(404);
    const mine = await (await me(req('/api/referrals/me', { token: priya }), undefined)).json();
    expect(mine).toMatchObject({ code: 'PRIYA1500', url: expect.stringContaining('/r/PRIYA1500') });
    expect(mine.invites[0]).toMatchObject({ status: 'signed_up', inviteePhone: '•••••2345' });

    const id = mine.invites[0].id;
    const book = () =>
      markBooked(req(`/api/ops/referrals/${id}/booked`, { token: ops, body: {} }), ctx({ id }));
    expect((await book()).status).toBe(200);
    await book();
    const [p1] = await db.select().from(profiles).where(eq(profiles.id, PERSONAS.priya.id));
    expect(p1!.travelCreditPaise - p0!.travelCreditPaise).toBe(150_000);
    const pushes = await db
      .select()
      .from(notificationsLog)
      .where(
        and(
          eq(notificationsLog.profileId, PERSONAS.priya.id),
          eq(notificationsLog.title, 'Your friend booked!'),
        ),
      );
    expect(pushes).toHaveLength(1);
    expect(
      (await markBooked(req(`/api/ops/referrals/${id}/booked`, { token: priya, body: {} }), ctx({ id })))
        .status,
    ).toBe(403);
  });
});
