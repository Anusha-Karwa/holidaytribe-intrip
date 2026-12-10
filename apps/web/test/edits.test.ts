import { and, desc, eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  addonCatalog,
  bookings,
  edits,
  messages,
  notificationsLog,
  supplierPriceRules,
  tickets,
  trips,
} from '@ht/db';
import { PERSONAS, sid, TRIP_IDS } from '@ht/db/seed';
import { GET as bookingEdits } from '@/app/api/bookings/[id]/edits/route';
import { GET as getEdit } from '@/app/api/edits/[id]/route';
import { POST as cancel } from '@/app/api/edits/[id]/cancel/route';
import { POST as confirm } from '@/app/api/edits/[id]/confirm/route';
import { POST as pay } from '@/app/api/edits/[id]/pay/route';
import { POST as requote } from '@/app/api/edits/[id]/requote/route';
import { POST as quote } from '@/app/api/edits/quote/route';
import { POST as opsQuote } from '@/app/api/ops/edits/[id]/quote/route';
import { setAdapterOverrides } from '@/lib/adapters';
import { mockSuppliers } from '@/lib/adapters/mock';
import { getDb, getDbHandle } from '@/lib/db';
import { setDemoClock } from '@/lib/services/demoClock';
import { ctx, loginAs, req } from './helpers';

let priya: string, rohit: string, arjun: string, ops: string;
const bk = (k: string) => sid(`booking:${k}`);

const q = (body: unknown, token = priya) => quote(req('/api/edits/quote', { token, body }), undefined);
const post = (handler: typeof requote, id: string, path: string, body: unknown = {}, token = priya) =>
  handler(req(`/api/edits/${id}/${path}`, { token, body }), ctx({ id }));

beforeAll(async () => {
  await getDbHandle();
  setAdapterOverrides({ suppliers: mockSuppliers(getDb, { applyDelayMs: 0 }) });
  [priya, rohit, arjun, ops] = await Promise.all([
    loginAs('priya'),
    loginAs('rohit'),
    loginAs('arjun'),
    loginAs('ops'),
  ]);
  const db = await getDb();
  const [trip] = await db.select().from(trips).where(eq(trips.id, TRIP_IDS.bali));
  await setDemoClock(db, trip!, { preset: 'day-14' });
});

beforeEach(async () => {
  const db = await getDb();
  await db.update(tickets).set({ status: 'resolved', resolvedAt: new Date() });
  await db.update(bookings).set({ mockFail: false }).where(eq(bookings.tripId, TRIP_IDS.bali));
});

describe('self-serve edit flow (§9)', () => {
  it('quote → price changes on re-quote → pay → supplier fails → refund + SEV3 ticket (spec test)', async () => {
    const db = await getDb();
    const res = await q({
      tripId: TRIP_IDS.bali,
      bookingId: bk('bali-hotel-seminyak'),
      kind: 'extra_night',
      payload: {},
    });
    expect(res.status).toBe(201);
    const first = await res.json();
    expect(first.decision.mode).toBe('self_serve');
    expect(first.edit.status).toBe('quoted');
    expect(first.card).toMatchObject({ type: 'price_card', diffPaise: expect.any(Number) });
    const firstDiff = first.edit.diffPaise as number;
    expect(firstDiff).toBeGreaterThan(0);
    const id = first.edit.id as string;

    // Supplier price moves before payment.
    await db
      .update(supplierPriceRules)
      .set({ pricePaise: 1_550_000 })
      .where(eq(supplierPriceRules.id, sid('rule:bali-sem-night')));
    const r1 = await (await post(requote, id, 'requote')).json();
    expect(r1.changed).toBe(true);
    expect(r1.previousNewPricePaise).toBe(first.edit.newPricePaise);
    expect(r1.edit.diffPaise).toBeGreaterThan(firstDiff);
    expect(r1.order).toBeNull();

    // Traveller confirms the new price: unchanged now → payment order.
    const r2 = await (await post(requote, id, 'requote')).json();
    expect(r2.changed).toBe(false);
    expect(r2.edit.status).toBe('awaiting_payment');
    expect(r2.order).toMatchObject({ provider: 'mock', amountPaise: r1.edit.diffPaise });

    // A failed payment changes nothing.
    const bad = await post(pay, id, 'pay', { payment: { orderId: r2.order.id, status: 'failed' } });
    expect(bad.status).toBe(402);

    // Supplier will reject.
    await db
      .update(bookings)
      .set({ mockFail: true })
      .where(eq(bookings.id, bk('bali-hotel-seminyak')));
    const paid = await post(pay, id, 'pay', { payment: { orderId: r2.order.id, status: 'success' } });
    expect(paid.status).toBe(200);
    const after = await (await paid.json()).edit;
    expect(after.status).toBe('refunded');
    const [e] = await db.select().from(edits).where(eq(edits.id, id));
    expect(e!.payload.refundId).toMatch(/^rfnd_mock_/);
    const [t] = await db.select().from(tickets).where(eq(tickets.id, e!.ticketId!));
    expect(t).toMatchObject({ severity: 'SEV3', topic: 'change', status: 'waiting_human' });
    expect(t!.aiSummary).toMatch(/Auto-refunded/);
    const [m] = await db
      .select()
      .from(messages)
      .where(and(eq(messages.tripId, TRIP_IDS.bali), eq(messages.sender, 'avni')))
      .orderBy(desc(messages.createdAt))
      .limit(1);
    expect(m!.body).toMatch(/refunded .* in full/);

    await db
      .update(supplierPriceRules)
      .set({ pricePaise: 1_400_000 })
      .where(eq(supplierPriceRules.id, sid('rule:bali-sem-night')));
  });

  it('free pickup change: confirm → supplier confirms → booking re-timed, push + chat message', async () => {
    const db = await getDb();
    const [b] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bk('bali-transfer-arrival')));
    const newStartAt = new Date(b!.startAt.getTime() + 60 * 60_000).toISOString();
    const first = await (
      await q({ tripId: TRIP_IDS.bali, bookingId: b!.id, kind: 'pickup_time', payload: { newStartAt } })
    ).json();
    expect(first.edit).toMatchObject({ status: 'quoted', diffPaise: 0 });
    const id = first.edit.id;
    // Paying a free change is refused; confirm is the path.
    expect((await (await post(requote, id, 'requote')).json()).order).toBeNull();
    const done = await (await post(confirm, id, 'confirm')).json();
    expect(done.edit.status).toBe('confirmed');
    const [after] = await db.select().from(bookings).where(eq(bookings.id, b!.id));
    expect(after!.startAt.toISOString()).toBe(newStartAt);
    expect(after!.details.previousStartAt).toBe(b!.startAt.toISOString());
    const [push] = await db
      .select()
      .from(notificationsLog)
      .where(eq(notificationsLog.profileId, PERSONAS.priya.id))
      .orderBy(desc(notificationsLog.createdAt))
      .limit(1);
    expect(push).toMatchObject({ title: 'Change confirmed' });
    expect(push!.body).toMatch(/pickup is now/);
    // Put it back for other tests.
    await db
      .update(bookings)
      .set({ startAt: b!.startAt, endAt: b!.endAt, details: b!.details })
      .where(eq(bookings.id, b!.id));
  });

  it('add an activity: price × people → pay → a new booking appears', async () => {
    const db = await getDb();
    const [a] = await db
      .select()
      .from(addonCatalog)
      .where(eq(addonCatalog.id, sid('addon-cooking')));
    const first = await (
      await q({ tripId: TRIP_IDS.bali, kind: 'add_activity', payload: { addonId: a!.id, people: 2 } })
    ).json();
    expect(first.edit.diffPaise).toBe(a!.pricePaisePerPerson * 2);
    const r = await (await post(requote, first.edit.id, 'requote')).json();
    const res = await (
      await post(pay, first.edit.id, 'pay', { payment: { orderId: r.order.id, status: 'success' } })
    ).json();
    expect(res.edit.status).toBe('confirmed');
    const added = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.tripId, TRIP_IDS.bali), eq(bookings.title, a!.title)));
    expect(added).toHaveLength(1);
    expect(added[0]!.pricePaise).toBe(a!.pricePaisePerPerson * 2);
    await db.delete(bookings).where(eq(bookings.id, added[0]!.id));
  });

  it('an expired self-serve quote gets a fresh price on re-quote', async () => {
    const db = await getDb();
    const first = await (
      await q({
        tripId: TRIP_IDS.bali,
        bookingId: bk('bali-hotel-seminyak'),
        kind: 'extra_night',
        payload: {},
      })
    ).json();
    await db
      .update(edits)
      .set({ quoteExpiresAt: new Date(Date.now() - 1000 * 3600 * 24 * 30) })
      .where(eq(edits.id, first.edit.id));
    const r = await (await post(requote, first.edit.id, 'requote')).json();
    expect(r.changed).toBe(false);
    expect(r.edit.status).toBe('awaiting_payment');
  });

  it('"Keep my plan" drops the quote', async () => {
    const first = await (
      await q({
        tripId: TRIP_IDS.bali,
        bookingId: bk('bali-hotel-seminyak'),
        kind: 'extra_night',
        payload: {},
      })
    ).json();
    expect((await post(cancel, first.edit.id, 'cancel')).status).toBe(200);
    const v = await (
      await getEdit(req(`/api/edits/${first.edit.id}`, { token: priya }), ctx({ id: first.edit.id }))
    ).json();
    expect(v.edit.status).toBe('rejected');
    expect((await post(requote, first.edit.id, 'requote')).status).toBe(409);
  });
});

describe('agent-led edits', () => {
  it('change hotel → request + SEV3 → ops quote → Price Card → pay → confirmed, ticket resolved', async () => {
    const db = await getDb();
    const res = await q({
      tripId: TRIP_IDS.bali,
      bookingId: bk('bali-hotel-ubud'),
      kind: 'change_hotel',
      payload: { notes: 'Somewhere closer to the centre' },
    });
    const first = await res.json();
    expect(first.decision.mode).toBe('agent_led');
    expect(first.edit.status).toBe('draft');
    expect(first.card).toBeNull();
    expect(first.ticketId).toBeTruthy();
    // Nothing to pay before the expert quotes.
    expect((await post(requote, first.edit.id, 'requote')).status).toBe(409);

    const qres = await opsQuote(
      req(`/api/ops/edits/${first.edit.id}/quote`, {
        token: ops,
        body: { diffPaise: 1_200_000, note: 'Alaya Resort Ubud, same dates, breakfast included.' },
      }),
      ctx({ id: first.edit.id }),
    );
    expect(qres.status).toBe(200);
    const quoted = await qres.json();
    expect(quoted.card).toMatchObject({ diffPaise: 1_200_000, terms: expect.stringMatching(/Alaya/) });
    // Travellers can't send quotes.
    const no = await opsQuote(
      req(`/api/ops/edits/${first.edit.id}/quote`, { token: priya, body: { diffPaise: 1 } }),
      ctx({ id: first.edit.id }),
    );
    expect(no.status).toBe(403);

    const r = await (await post(requote, first.edit.id, 'requote')).json();
    expect(r.changed).toBe(false);
    expect(r.order.amountPaise).toBe(1_200_000);
    const done = await (
      await post(pay, first.edit.id, 'pay', { payment: { orderId: r.order.id, status: 'success' } })
    ).json();
    expect(done.edit.status).toBe('confirmed');
    const [t] = await db.select().from(tickets).where(eq(tickets.id, first.ticketId));
    expect(t!.status).toBe('resolved');
  });
});

describe('edit access control', () => {
  it('only the trip lead can request changes; others are told who can', async () => {
    const res = await q(
      { tripId: TRIP_IDS.bali, bookingId: bk('bali-hotel-seminyak'), kind: 'extra_night', payload: {} },
      rohit,
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatchObject({
      code: 'lead_only',
      message: expect.stringMatching(/Ask Priya/),
    });
  });

  it('a traveller from another trip cannot see or act on an edit', async () => {
    const first = await (
      await q({
        tripId: TRIP_IDS.bali,
        bookingId: bk('bali-hotel-seminyak'),
        kind: 'extra_night',
        payload: {},
      })
    ).json();
    const g = await getEdit(req(`/api/edits/${first.edit.id}`, { token: arjun }), ctx({ id: first.edit.id }));
    expect(g.status).toBe(403);
    expect((await post(requote, first.edit.id, 'requote', {}, arjun)).status).toBe(403);
  });

  it('"Change this" lists options with reasons for disabled ones', async () => {
    const res = await bookingEdits(
      req(`/api/bookings/${bk('bali-hotel-ubud')}/edits`, { token: rohit }),
      ctx({ id: bk('bali-hotel-ubud') }),
    );
    const body = await res.json();
    expect(body.isLead).toBe(false);
    const kinds = body.options.map((o: { kind: string }) => o.kind);
    expect(kinds).toEqual(expect.arrayContaining(['room_upgrade', 'meal_preference', 'change_hotel']));
    expect(body.options.every((o: { decision: { mode: string } }) => o.decision.mode === 'blocked')).toBe(
      true,
    );
  });
});
