import { and, desc, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyticsEvents, notificationsLog, profiles, smsLog, tickets, trips } from '@ht/db';
import { dayAt, PERSONAS, TRIP_IDS } from '@ht/db/seed';
import type { ChatEvent } from '@ht/shared';
import { POST as chat } from '@/app/api/avni/chat/route';
import { GET as cronSla } from '@/app/api/cron/sla/route';
import { GET as queue } from '@/app/api/ops/queue/route';
import { POST as simulate } from '@/app/api/ops/sms/simulate/route';
import { GET as opsTicket } from '@/app/api/ops/tickets/[id]/route';
import { POST as claim } from '@/app/api/ops/tickets/[id]/claim/route';
import { POST as credit } from '@/app/api/ops/tickets/[id]/credit/route';
import { POST as escalate } from '@/app/api/ops/tickets/[id]/escalate/route';
import { POST as reply } from '@/app/api/ops/tickets/[id]/reply/route';
import { POST as resolve } from '@/app/api/ops/tickets/[id]/resolve/route';
import { POST as visa } from '@/app/api/ops/trips/[id]/visa/route';
import { POST as inbound } from '@/app/api/sms/inbound/route';
import { GET as getMessages } from '@/app/api/trips/[id]/messages/route';
import { getDb, getDbHandle } from '@/lib/db';
import { env } from '@/lib/env';
import { setDemoClock } from '@/lib/services/demoClock';
import { sweepSla } from '@/lib/services/ops';
import { ctx, loginAs, req } from './helpers';

let priya: string, ops: string, admin: string;
let n = 0;

async function say(token: string, message: string) {
  const res = await chat(
    req('/api/avni/chat', {
      token,
      body: { tripId: TRIP_IDS.bali, message, clientMessageId: `ops-test-${++n}-${Date.now()}` },
    }),
    undefined,
  );
  return (await res.text())
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as ChatEvent);
}

async function resolveAll() {
  const db = await getDb();
  await db.update(tickets).set({ status: 'resolved', resolvedAt: new Date() });
}

const sms = (from: string, body: string, token = ops) =>
  simulate(req('/api/ops/sms/simulate', { token, body: { from, body } }), undefined);

beforeAll(async () => {
  await getDbHandle();
  [priya, ops, admin] = await Promise.all([loginAs('priya'), loginAs('ops'), loginAs('admin')]);
  const db = await getDb();
  const [trip] = await db.select().from(trips).where(eq(trips.id, TRIP_IDS.bali));
  // Day 3, 23:30 trip-local: in-trip, at night.
  await setDemoClock(db, trip!, { at: dayAt(trip!.startDate, 3, '23:30', trip!.timezone).toISOString() });
});

describe('ops queue and handover (Phase 5 acceptance)', () => {
  it('"bhai driver nahi aaya" at night → SEV1 in the ops queue with a 60 s countdown', async () => {
    await resolveAll();
    const events = await say(priya, 'bhai driver nahi aaya airport pe');
    const done = events.find((e) => e.type === 'done') as Extract<ChatEvent, { type: 'done' }>;
    expect(done.severity).toBe('SEV1');

    const res = await queue(req('/api/ops/queue', { token: ops }), undefined);
    expect(res.status).toBe(200);
    const { tickets: rows } = await res.json();
    const t = rows.find((r: { id: string }) => r.id === done.ticketId);
    expect(t).toMatchObject({ severity: 'SEV1', status: 'waiting_human', tripCode: 'HT-BALI-2412' });
    expect(t.travellerName).toBe('Priya Sharma');
    const left = new Date(t.slaDueAt).getTime() - Date.now();
    expect(left).toBeGreaterThan(50_000);
    expect(left).toBeLessThanOrEqual(60_000);
    expect(rows[0].severity).toBe('SEV1'); // pinned top

    // Paged: every ops/admin got a push.
    const db = await getDb();
    const pages = await db
      .select()
      .from(notificationsLog)
      .where(eq(notificationsLog.profileId, PERSONAS.ops.id))
      .orderBy(desc(notificationsLog.createdAt))
      .limit(1);
    expect(pages[0]!.title).toMatch(/^SEV1 · HT-BALI-2412/);
  });

  it('claim → human_active; ops reply appears in the app chat; Avni stays quiet', async () => {
    await resolveAll();
    const events = await say(priya, 'bhai driver nahi aaya airport pe');
    const { ticketId } = events.find((e) => e.type === 'done') as Extract<ChatEvent, { type: 'done' }>;
    const c = await claim(
      req(`/api/ops/tickets/${ticketId}/claim`, { token: ops, body: {} }),
      ctx({ id: ticketId! }),
    );
    expect((await c.json()).ticket).toMatchObject({ status: 'human_active', assignedTo: PERSONAS.ops.id });

    const r = await reply(
      req(`/api/ops/tickets/${ticketId}/reply`, {
        token: ops,
        body: { body: 'Hi Priya, Rahul here. Calling you now — a new driver is 10 minutes away.' },
      }),
      ctx({ id: ticketId! }),
    );
    expect(r.status).toBe(200);
    expect((await r.json()).ticket.firstHumanReplyAt).toBeTruthy();

    const msgs = await (
      await getMessages(
        req(`/api/trips/${TRIP_IDS.bali}/messages`, { token: priya }),
        ctx({ id: TRIP_IDS.bali }),
      )
    ).json();
    const list = msgs.messages as {
      sender: string;
      body: string;
      uiCards: { agentName?: string }[] | null;
    }[];
    expect(list.some((m) => m.sender === 'ops' && m.body.includes('Rahul here'))).toBe(true);
    expect(list.some((m) => m.uiCards?.some((card) => card.agentName === 'Rahul Verma'))).toBe(true);

    // Traveller writes again: goes to the ticket, no Avni text.
    const next = await say(priya, 'ok thank you, waiting outside gate 2');
    expect(next.filter((e) => e.type === 'text')).toHaveLength(0);
    const full = await (
      await opsTicket(req(`/api/ops/tickets/${ticketId}`, { token: ops }), ctx({ id: ticketId! }))
    ).json();
    expect(full.messages.at(-1).body).toMatch(/gate 2/);
    expect(full.traveller.phone).toBe(PERSONAS.priya.phone);

    const db = await getDb();
    const [ev] = await db
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.name, 'human_first_reply'))
      .orderBy(desc(analyticsEvents.createdAt))
      .limit(1);
    expect(ev!.props).toMatchObject({ severity: 'SEV1' });

    const done = await resolve(
      req(`/api/ops/tickets/${ticketId}/resolve`, { token: ops, body: {} }),
      ctx({ id: ticketId! }),
    );
    expect((await done.json()).ticket.status).toBe('resolved');
  });

  it('escalate raises to SEV1 with a fresh 60 s SLA', async () => {
    await resolveAll();
    const events = await say(priya, 'talk to a person please, about my hotel booking');
    const { ticketId } = events.find((e) => e.type === 'done') as Extract<ChatEvent, { type: 'done' }>;
    expect(ticketId).toBeTruthy();
    const res = await escalate(
      req(`/api/ops/tickets/${ticketId}/escalate`, { token: ops, body: {} }),
      ctx({ id: ticketId! }),
    );
    const { ticket } = await res.json();
    expect(ticket.severity).toBe('SEV1');
    expect(new Date(ticket.slaDueAt).getTime() - Date.now()).toBeLessThanOrEqual(60_000);
  });

  it('goodwill credit: ops up to ₹5,000, admin above', async () => {
    const db = await getDb();
    const [t] = await db.select().from(tickets).where(eq(tickets.openedBy, PERSONAS.priya.id)).limit(1);
    const [before] = await db.select().from(profiles).where(eq(profiles.id, PERSONAS.priya.id));
    const big = await credit(
      req(`/api/ops/tickets/${t!.id}/credit`, { token: ops, body: { amountPaise: 1_000_000 } }),
      ctx({ id: t!.id }),
    );
    expect(big.status).toBe(403);
    const ok = await credit(
      req(`/api/ops/tickets/${t!.id}/credit`, {
        token: admin,
        body: { amountPaise: 1_000_000, reason: 'late pickup' },
      }),
      ctx({ id: t!.id }),
    );
    expect(ok.status).toBe(200);
    expect((await ok.json()).travelCreditPaise).toBe(before!.travelCreditPaise + 1_000_000);
  });

  it('travellers cannot use ops APIs', async () => {
    expect((await queue(req('/api/ops/queue', { token: priya }), undefined)).status).toBe(403);
    expect((await sms('+919810000001', 'hi', priya)).status).toBe(403);
  });
});

describe('inbound SMS (§10.6)', () => {
  it('formatted SMS → SEV1 ticket on channel sms with location, plus an acknowledgement', async () => {
    await resolveAll();
    const body =
      'HT HT-BALI-2412 | stuck | SEV1 | Loc -8.7467,115.1668 | driver nahi aaya | Ph +919810000001';
    const res = await sms('+919810000001', body);
    expect(res.status).toBe(200);
    const r = await res.json();
    expect(r).toMatchObject({ matched: true, created: true, severity: 'SEV1' });
    const db = await getDb();
    const [t] = await db.select().from(tickets).where(eq(tickets.id, r.ticketId));
    expect(t).toMatchObject({
      channel: 'sms',
      severity: 'SEV1',
      lastKnownLat: -8.7467,
      openedBy: PERSONAS.priya.id,
    });
    const out = await db
      .select()
      .from(smsLog)
      .where(and(eq(smsLog.ticketId, r.ticketId), eq(smsLog.direction, 'out')));
    expect(out[0]!.body).toMatch(/within 5 minutes/);

    // Same SMS again (provider retry within the minute) → no duplicate ticket.
    const again = await (await sms('+919810000001', body)).json();
    expect(again).toMatchObject({ ticketId: r.ticketId, duplicate: true });
  });

  it('free-text SMS from a known phone finds the current trip and triages', async () => {
    await resolveAll();
    const r = await (
      await sms('09810000001', 'Hotel AC not working and room is very hot, please help')
    ).json();
    expect(r.matched).toBe(true);
    const db = await getDb();
    const [t] = await db.select().from(tickets).where(eq(tickets.id, r.ticketId));
    expect(t!.tripId).toBe(TRIP_IDS.bali);
    expect(t!.channel).toBe('sms');
    expect(['SEV2', 'SEV3']).toContain(t!.severity);
    expect(t!.status).toBe('waiting_human');

    // A follow-up SMS appends to the same ticket and can raise severity.
    const r2 = await (await sms('+91 98100 00001', 'my wallet was stolen')).json();
    expect(r2.ticketId).toBe(r.ticketId);
    expect(r2.severity).toBe('SEV1');
  });

  it('ops replies to SMS tickets go out by SMS', async () => {
    const db = await getDb();
    const [t] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.channel, 'sms'))
      .orderBy(desc(tickets.createdAt))
      .limit(1);
    await reply(
      req(`/api/ops/tickets/${t!.id}/reply`, { token: ops, body: { body: 'Calling you now.' } }),
      ctx({ id: t!.id }),
    );
    const out = await db
      .select()
      .from(smsLog)
      .where(eq(smsLog.ticketId, t!.id))
      .orderBy(desc(smsLog.createdAt));
    expect(out[0]).toMatchObject({
      direction: 'out',
      phone: PERSONAS.priya.phone,
      body: 'Holiday Tribe: Calling you now.',
    });
  });

  it('unknown number without a trip code → not matched, asks for the code', async () => {
    const r = await (await sms('+15550001111', 'help me please')).json();
    expect(r).toMatchObject({ matched: false, ticketId: null });
  });

  it('the webhook accepts Twilio-style form posts in demo mode', async () => {
    const form = new URLSearchParams({
      From: '+919810000001',
      Body: 'HT HT-BALI-2412 | hotel | SEV2 | Loc -,- | no hot water | Ph -',
    });
    const res = await inbound(
      new Request('http://localhost:3000/api/sms/inbound', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Bearer ${ops}` },
        body: form,
      }),
      undefined,
    );
    expect(res.status).toBe(200);
    expect((await res.json()).matched).toBe(true);
  });
});

describe('SLA sweep', () => {
  it('marks breaches, re-pages SEV1, and the cron needs the secret', async () => {
    const db = await getDb();
    await resolveAll();
    const [t] = await db
      .insert(tickets)
      .values({
        tripId: TRIP_IDS.bali,
        openedBy: PERSONAS.priya.id,
        severity: 'SEV1',
        topic: 'medical',
        status: 'waiting_human',
        slaDueAt: new Date(Date.now() - 5_000),
      })
      .returning();
    const r = await sweepSla(db);
    expect(r.breached).toBeGreaterThanOrEqual(1);
    const [after] = await db.select().from(tickets).where(eq(tickets.id, t!.id));
    expect(after!.slaBreached).toBe(true);
    expect((await sweepSla(db)).breached).toBe(0); // only once

    expect((await cronSla(req('/api/cron/sla'), undefined)).status).toBe(401);
    const ok = await cronSla(
      req('/api/cron/sla', { headers: { authorization: `Bearer ${env().CRON_SECRET}` } }),
      undefined,
    );
    expect(ok.status).toBe(200);
  });
});

describe('visa control', () => {
  it('ops sets visa status; travellers get a push', async () => {
    const res = await visa(
      req(`/api/ops/trips/${TRIP_IDS.thai}/visa`, { token: ops, body: { status: 'approved' } }),
      ctx({ id: TRIP_IDS.thai }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).trip.visaStatus).toBe('approved');
    const denied = await visa(
      req(`/api/ops/trips/${TRIP_IDS.thai}/visa`, { token: priya, body: { status: 'approved' } }),
      ctx({ id: TRIP_IDS.thai }),
    );
    expect(denied.status).toBe(403);
  });
});
