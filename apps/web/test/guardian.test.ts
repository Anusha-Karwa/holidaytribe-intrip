import { and, desc, eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  bookings,
  guardianEvents,
  messages,
  notificationsLog,
  profiles,
  smsLog,
  tickets,
  trips,
} from '@ht/db';
import { PERSONAS, sid, TRIP_IDS } from '@ht/db/seed';
import type { ChatEvent } from '@ht/shared';
import { POST as chat } from '@/app/api/avni/chat/route';
import { GET as cronGuardian } from '@/app/api/cron/guardian/route';
import { POST as quote } from '@/app/api/edits/quote/route';
import { POST as simulateRoute } from '@/app/api/ops/trips/[id]/guardian-simulate/route';
import { GET as timeline } from '@/app/api/trips/[id]/timeline/route';
import { setAdapterOverrides } from '@/lib/adapters';
import { mockSuppliers } from '@/lib/adapters/mock';
import { getDb, getDbHandle } from '@/lib/db';
import { env } from '@/lib/env';
import { setDemoClock } from '@/lib/services/demoClock';
import { ctx, loginAs, req } from './helpers';

let priya: string, ops: string;
const bk = (k: string) => sid(`booking:${k}`);
const sim = (action: string, token = ops, minutes?: number) =>
  simulateRoute(
    req(`/api/ops/trips/${TRIP_IDS.bali}/guardian-simulate`, { token, body: { action, minutes } }),
    ctx({ id: TRIP_IDS.bali }),
  );

async function clock(preset: 'day-1' | 'arrival' | 'day3-1400' | 'day-14') {
  const db = await getDb();
  const [trip] = await db.select().from(trips).where(eq(trips.id, TRIP_IDS.bali));
  await setDemoClock(db, trip!, { preset });
}

beforeAll(async () => {
  await getDbHandle();
  setAdapterOverrides({ suppliers: mockSuppliers(getDb, { applyDelayMs: 0 }) });
  [priya, ops] = await Promise.all([loginAs('priya'), loginAs('ops')]);
});

beforeEach(async () => {
  const db = await getDb();
  await sim('reset');
  await db.update(tickets).set({ status: 'resolved', resolvedAt: new Date() });
});

describe('Avni Guardian', () => {
  it('arrival delay 130 min → transfer re-timed + event + push + timeline (spec test)', async () => {
    await clock('day-1');
    const db = await getDb();
    const [before] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bk('bali-transfer-arrival')));
    const [flight] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bk('bali-flight-out')));
    const res = await sim('delay_arrival', ops, 130);
    expect(res.status).toBe(200);
    const { events } = await res.json();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'flight_delayed', actionStatus: 'auto_done' });
    expect(events[0].travellerMessage).toMatch(
      /^Your flight is 2h 10m late\. I've moved your pickup to \d\d:\d\d and told Sawah Indah/,
    );

    const [after] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bk('bali-transfer-arrival')));
    expect(after!.startAt.getTime()).toBe(flight!.endAt!.getTime() + (130 + 30) * 60_000);
    expect(after!.details.guardian).toMatchObject({ originalStartAt: before!.startAt.toISOString() });

    const [push] = await db
      .select()
      .from(notificationsLog)
      .where(eq(notificationsLog.profileId, PERSONAS.priya.id))
      .orderBy(desc(notificationsLog.createdAt))
      .limit(1);
    expect(push).toMatchObject({ title: 'Avni Guardian' });

    const tl = await (
      await timeline(
        req(`/api/trips/${TRIP_IDS.bali}/timeline`, { token: priya }),
        ctx({ id: TRIP_IDS.bali }),
      )
    ).json();
    const item = tl.days
      .flatMap((d: { items: unknown[] }) => d.items)
      .find((i: { id: string }) => i.id === after!.id);
    expect(item.guardian[0]).toMatchObject({ kind: 'flight_delayed', actionStatus: 'auto_done' });

    // Running again with the same status does nothing (dedupe); reset restores the pickup.
    expect((await (await sim('run')).json()).events).toHaveLength(0);
    await sim('reset');
    const [restored] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bk('bali-transfer-arrival')));
    expect(restored!.startAt.toISOString()).toBe(before!.startAt.toISOString());
  });

  it('a bigger delay later re-times from the original pickup (no compounding)', async () => {
    await clock('day-1');
    const db = await getDb();
    const [flight] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bk('bali-flight-out')));
    await sim('delay_arrival', ops, 60);
    await sim('delay_arrival', ops, 130);
    const [after] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, bk('bali-transfer-arrival')));
    expect(after!.startAt.getTime()).toBe(flight!.endAt!.getTime() + 160 * 60_000);
    const evs = await db.select().from(guardianEvents).where(eq(guardianEvents.tripId, TRIP_IDS.bali));
    expect(evs).toHaveLength(2);
  });

  it('cancelled return flight → SEV2 ticket for ops (human), traveller told options in 20 min', async () => {
    const { events } = await (await sim('cancel_return')).json();
    expect(events[0]).toMatchObject({ kind: 'flight_cancelled', actionStatus: 'escalated' });
    const db = await getDb();
    const [t] = await db.select().from(tickets).where(eq(tickets.id, events[0].ticketId));
    expect(t).toMatchObject({ severity: 'SEV2', channel: 'guardian', status: 'waiting_human' });
  });

  it('driver not checked in → escalated ticket with plan B; "we took a taxi" → refund check', async () => {
    await clock('arrival');
    const { events } = await (await sim('driver_not_checked_in')).json();
    expect(events[0].kind).toBe('driver_late');
    expect(events[0].travellerMessage).toMatch(/take an official taxi; we'll refund the fare/);
    const db = await getDb();
    const [t] = await db.select().from(tickets).where(eq(tickets.id, events[0].ticketId));
    expect(['SEV1', 'SEV2']).toContain(t!.severity);

    const res = await chat(
      req('/api/avni/chat', {
        token: priya,
        body: {
          tripId: TRIP_IDS.bali,
          message: 'No worries, we took a taxi',
          clientMessageId: `g-fixed-${Date.now()}`,
        },
      }),
      undefined,
    );
    const evs = (await res.text())
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as ChatEvent);
    const text = evs.map((e) => (e.type === 'text' ? e.delta : '')).join('');
    expect(text).toBe("Glad you're on your way. Send a photo of the receipt and we'll refund the taxi.");
    const [t2] = await db.select().from(tickets).where(eq(tickets.id, events[0].ticketId));
    expect(t2).toMatchObject({ severity: 'SEV3', topic: 'refund_check' });
  });

  it('SMS summary when the traveller has not been seen for > 10 min during the trip', async () => {
    await clock('arrival');
    const db = await getDb();
    await db
      .update(profiles)
      .set({ lastSeenAt: new Date(Date.now() - 60 * 60_000) })
      .where(eq(profiles.id, PERSONAS.priya.id));
    const { events } = await (await sim('driver_not_checked_in')).json();
    const sms = await db
      .select()
      .from(smsLog)
      .where(eq(smsLog.phone, PERSONAS.priya.phone))
      .orderBy(desc(smsLog.createdAt))
      .limit(1);
    expect(sms[0]!.body).toContain(events[0].travellerMessage.slice(0, 40));
  });

  it('rain ≥ 70% on an outdoor activity → ask with a swap card; swap credits the activity (no change fee)', async () => {
    await clock('day3-1400');
    const { events } = await (await sim('rain_tomorrow')).json();
    expect(events[0]).toMatchObject({ kind: 'rain_forecast', actionStatus: 'needs_traveller' });
    const db = await getDb();
    const [m] = await db
      .select()
      .from(messages)
      .where(and(eq(messages.tripId, TRIP_IDS.bali), eq(messages.sender, 'avni')))
      .orderBy(desc(messages.createdAt))
      .limit(1);
    const card = (
      m!.uiCards as {
        type: string;
        action: { kind: string; payload: { kind: string; payload: Record<string, unknown> } };
      }[]
    )[0]!;
    expect(card).toMatchObject({ type: 'confirm_card', action: { kind: 'request_edit' } });
    const q = await (
      await quote(
        req('/api/edits/quote', {
          token: priya,
          body: {
            tripId: TRIP_IDS.bali,
            kind: card.action.payload.kind,
            payload: card.action.payload.payload,
          },
        }),
        undefined,
      )
    ).json();
    expect(q.decision.mode).toBe('self_serve');
    expect(q.card.item).toMatch(/instead of/);
  });

  it('cron needs the secret; ops-only simulator', async () => {
    expect((await cronGuardian(req('/api/cron/guardian'), undefined)).status).toBe(401);
    const ok = await cronGuardian(
      req('/api/cron/guardian', { headers: { 'x-cron-secret': env().CRON_SECRET } }),
      undefined,
    );
    expect(ok.status).toBe(200);
    expect((await sim('run', priya)).status).toBe(403);
  });
});
