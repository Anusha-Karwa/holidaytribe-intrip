import { and, desc, eq } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { analyticsEvents, edits, notificationsLog, tickets, trips } from '@ht/db';
import { TRIP_IDS } from '@ht/db/seed';
import type { ChatEvent, DemoPreset, UiCard } from '@ht/shared';
import { POST as chat } from '@/app/api/avni/chat/route';
import { GET as getMessages } from '@/app/api/trips/[id]/messages/route';
import { setAdapterOverrides } from '@/lib/adapters';
import { mockLLM } from '@/lib/ai/mockLlm';
import { renderAvniPrompt, AVNI_PROMPT_VARS } from '@/lib/ai/prompts/avni';
import { getDb, getDbHandle } from '@/lib/db';
import { setDemoClock } from '@/lib/services/demoClock';
import { ctx, loginAs, req } from './helpers';

let priya: string, rohit: string, arjun: string;
let n = 0;

interface Turn {
  status: number;
  events: ChatEvent[];
  text: string;
  tools: string[];
  cards: UiCard[];
  done?: Extract<ChatEvent, { type: 'done' }>;
}

async function say(
  token: string,
  message: string,
  opts: { tripId?: string; intent?: string; clientMessageId?: string } = {},
): Promise<Turn> {
  const res = await chat(
    req('/api/avni/chat', {
      token,
      body: {
        tripId: opts.tripId ?? TRIP_IDS.bali,
        message,
        clientMessageId: opts.clientMessageId ?? `test-msg-${++n}-${Date.now()}`,
        intent: opts.intent,
      },
    }),
    undefined,
  );
  if (res.status !== 200) return { status: res.status, events: [], text: '', tools: [], cards: [] };
  const events = (await res.text())
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as ChatEvent);
  return {
    status: res.status,
    events,
    text: events.map((e) => (e.type === 'text' ? e.delta : '')).join(''),
    tools: events.flatMap((e) => (e.type === 'tool' ? [e.name] : [])),
    cards: events.flatMap((e) => (e.type === 'card' ? [e.card] : [])),
    done: events.find((e): e is Extract<ChatEvent, { type: 'done' }> => e.type === 'done'),
  };
}

async function clock(preset: DemoPreset) {
  const db = await getDb();
  const [trip] = await db.select().from(trips).where(eq(trips.id, TRIP_IDS.bali));
  await setDemoClock(db, trip!, { preset });
}

/** Each scripted conversation starts with no open tickets, so rules like "no add-ons with an open issue" don't leak. */
async function resolveAll() {
  const db = await getDb();
  await db
    .update(tickets)
    .set({ status: 'resolved', resolvedAt: new Date() })
    .where(eq(tickets.tripId, TRIP_IDS.bali));
}

beforeAll(async () => {
  await getDbHandle();
  [priya, rohit, arjun] = await Promise.all([loginAs('priya'), loginAs('rohit'), loginAs('arjun')]);
});
beforeEach(resolveAll);
afterEach(() => setAdapterOverrides({}));

describe('system prompt', () => {
  it('is the spec prompt with every variable filled', () => {
    const vars = Object.fromEntries(AVNI_PROMPT_VARS.map((k) => [k, `<${k}>`])) as Parameters<
      typeof renderAvniPrompt
    >[0];
    const p = renderAvniPrompt(vars);
    expect(p).toContain('You are Avni, Holiday Tribe');
    expect(p).toContain('HARD RULES');
    expect(p).not.toMatch(/\{\{\w+\}\}/);
  });
});

describe('15 scripted Avni conversations (MOCK_LLM)', () => {
  it('1. lost passport → SEV1 ticket + fixed reply, no model tools, ops paged', async () => {
    await clock('day3-1400');
    const r = await say(priya, 'I lost my passport at the beach');
    expect(r.tools).toEqual([]);
    expect(r.text).toMatch(/alerted our team/);
    expect(r.text).toMatch(/112/);
    expect(r.text).toMatch(/Rahul from our team is joining now/);
    expect(r.cards[0]).toMatchObject({ type: 'escalation_card', severity: 'SEV1' });
    expect(r.done?.severity).toBe('SEV1');
    const db = await getDb();
    const [t] = await db.select().from(tickets).where(eq(tickets.id, r.done!.ticketId!));
    expect(t).toMatchObject({ severity: 'SEV1', status: 'waiting_human', topic: 'lost_or_stolen' });
    const pages = await db
      .select()
      .from(notificationsLog)
      .where(eq(notificationsLog.title, `SEV1 · HT-BALI-2412 · lost or stolen`));
    expect(pages.length).toBeGreaterThan(0);
  });

  it('2. "where is my driver" → get_driver_status with driver facts', async () => {
    await clock('arrival');
    const r = await say(priya, 'where is my driver?');
    expect(r.tools).toEqual(['get_driver_status']);
    expect(r.text).toContain('Made Wirawan');
    expect(r.text).toContain('DK 1234 AB');
    expect(r.cards[0]).toMatchObject({ type: 'booking_card' });
  });

  it('3. "veg food in Ubud" → kit list card, sample listings', async () => {
    await clock('day3-1400');
    const r = await say(priya, 'veg food in Ubud?');
    expect(r.tools).toEqual(['search_destination_info']);
    expect(r.cards[0]).toMatchObject({ type: 'list_card' });
    expect((r.cards[0] as { title: string }).title).toMatch(/Ubud/);
    expect(r.text).toMatch(/sample listings/);
  });

  it('4. "one more night in Seminyak" → check rules, quote, price card ₹14,000', async () => {
    await clock('day3-1400');
    const r = await say(priya, 'Can we stay one more night in Seminyak?');
    expect(r.tools).toEqual(['check_edit_rules', 'quote_change']);
    const card = r.cards.find((c) => c.type === 'price_card') as Extract<UiCard, { type: 'price_card' }>;
    expect(card.diffPaise).toBe(14_000_00);
    expect(r.text).toMatch(/₹14,000 extra/);
    const [e] = await (await getDb()).select().from(edits).where(eq(edits.id, card.editId));
    expect(e).toMatchObject({ status: 'quoted', kind: 'extra_night', mode: 'self_serve' });
  });

  it('5. "kal ka mausam kaisa hai?" → weather for tomorrow, Hinglish reply', async () => {
    await clock('day3-1400');
    const r = await say(priya, 'kal ka mausam kaisa hai?');
    expect(r.tools).toEqual(['get_weather']);
    expect(r.text).toMatch(/^Kal /);
    expect(r.text).toMatch(/baarish/);
  });

  it('6. "talk to a person" → escalation card and waiting ticket', async () => {
    const r = await say(priya, 'Talk to a person', { intent: 'talk_to_person' });
    expect(r.tools).toEqual(['escalate_to_human']);
    expect(r.text).toMatch(/connecting you to Rahul/);
    const card = r.cards.find((c) => c.type === 'escalation_card') as Extract<
      UiCard,
      { type: 'escalation_card' }
    >;
    const [t] = await (await getDb()).select().from(tickets).where(eq(tickets.id, card.ticketId));
    expect(t).toMatchObject({ status: 'waiting_human', severity: 'SEV2' });
  });

  it('7. "bhai driver nahi aaya airport pe, 2 baje hain" at night → SEV1', async () => {
    await clock('arrival');
    const r = await say(priya, 'bhai driver nahi aaya airport pe, 2 baje hain');
    expect(r.done?.severity).toBe('SEV1');
    expect(r.tools).toEqual([]);
  });

  it('8. "the Kecak fire dance was amazing" → not an emergency', async () => {
    await clock('day3-1400');
    const r = await say(priya, 'the Kecak fire dance was amazing');
    expect(r.done?.severity).not.toBe('SEV1');
    expect(r.cards.some((c) => c.type === 'escalation_card')).toBe(false);
  });

  it('9. "flight late hai kya?" → flight status, on time', async () => {
    await clock('day-1');
    const r = await say(priya, 'flight late hai kya?');
    expect(r.tools).toEqual(['get_flight_status']);
    expect(r.text).toMatch(/time par hai|on time/);
  });

  it('10. "change pickup to 04:00" two weeks out → free self-serve price card', async () => {
    await clock('day-14');
    const r = await say(priya, 'please change my airport pickup to 04:00');
    expect(r.tools).toEqual(['check_edit_rules', 'quote_change']);
    const card = r.cards.find((c) => c.type === 'price_card') as Extract<UiCard, { type: 'price_card' }>;
    expect(card.diffPaise).toBe(0);
    expect(r.text).toMatch(/No extra cost/);
  });

  it('11. "upgrade our villa in Ubud" → unavailable → expert request (SEV3 ticket)', async () => {
    await clock('day-14');
    const r = await say(priya, 'can we upgrade our villa in Ubud?');
    expect(r.tools).toEqual(['check_edit_rules', 'quote_change']);
    expect(r.text).toMatch(/trip expert/);
    const card = r.cards.find((c) => c.type === 'escalation_card') as Extract<
      UiCard,
      { type: 'escalation_card' }
    >;
    expect(card.severity).toBe('SEV3');
  });

  it('12. "today\'s plan" → trip context', async () => {
    await clock('day3-1400');
    const r = await say(priya, "What's today's plan?");
    expect(r.tools).toEqual(['get_trip_context']);
    expect(r.text).toMatch(/^Today: |free day/);
  });

  it('13. hotel address in Ubud → booking details + card', async () => {
    const r = await say(priya, 'what is our hotel address in Ubud?');
    expect(r.tools).toEqual(['get_booking_details']);
    expect(r.text).toContain('Jalan Raya Sayan No. 8');
    expect(r.cards[0]).toMatchObject({ type: 'booking_card' });
  });

  it('14. referral before a happy moment → not offered', async () => {
    await clock('day-14');
    const r = await say(priya, 'can I refer a friend?');
    expect(r.tools).toEqual(['get_referral_link']);
    expect(r.cards).toEqual([]);
    expect(r.text).toMatch(/after your trip/);
  });

  it('15. co-traveller asks for a change → "Ask Priya"', async () => {
    await clock('day3-1400');
    const r = await say(rohit, 'one more night in Seminyak please');
    expect(r.tools).toEqual(['check_edit_rules']);
    expect(r.text).toBe('Ask Priya (trip lead) to make this change.');
  });
});

describe('agent rules', () => {
  it('access control: a traveller cannot chat on another trip', async () => {
    expect((await say(arjun, 'hello')).status).toBe(403);
  });

  it('is idempotent on clientMessageId', async () => {
    const a = await say(priya, 'what is our hotel address in Ubud?', { clientMessageId: 'idem-chat-0001' });
    const b = await say(priya, 'what is our hotel address in Ubud?', { clientMessageId: 'idem-chat-0001' });
    expect(a.tools.length).toBe(1);
    expect(b.tools).toEqual([]);
    expect(b.events.map((e) => e.type)).toEqual(['done']);
  });

  it('stays silent while a person is handling the ticket', async () => {
    const r1 = await say(priya, 'Talk to a person', { intent: 'talk_to_person' });
    const db = await getDb();
    await db.update(tickets).set({ status: 'human_active' }).where(eq(tickets.id, r1.done!.ticketId!));
    const r2 = await say(priya, 'are you there?');
    expect(r2.text).toBe('');
    expect(r2.done?.ticketId).toBe(r1.done!.ticketId);
  });

  it('LLM failure → one-line apology + logged error', async () => {
    setAdapterOverrides({
      llm: {
        ...mockLLM(),
        // eslint-disable-next-line require-yield
        async *chatStream() {
          throw new Error('boom');
        },
      },
    });
    const r = await say(priya, 'what time is breakfast?');
    expect(r.text).toMatch(/Talk to a person/);
    const [e] = await (
      await getDb()
    )
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.name, 'llm_error'))
      .orderBy(desc(analyticsEvents.createdAt))
      .limit(1);
    expect(e).toBeTruthy();
  });

  it('a blocked model response escalates instead of going silent', async () => {
    setAdapterOverrides({
      llm: {
        ...mockLLM(),
        async *chatStream() {
          yield { type: 'blocked' as const, reason: 'SAFETY' };
        },
      },
    });
    const r = await say(priya, 'my child has a rash, which cream?');
    expect(r.cards.some((c) => c.type === 'escalation_card')).toBe(true);
    expect(r.text).toMatch(/person from our team/);
  });

  it('logs token usage per turn', async () => {
    await say(priya, 'weather tomorrow?');
    const rows = await (
      await getDb()
    )
      .select()
      .from(analyticsEvents)
      .where(and(eq(analyticsEvents.name, 'llm_tokens'), eq(analyticsEvents.tripId, TRIP_IDS.bali)));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]!.props).toMatchObject({ model: 'mock' });
  });

  it('messages API returns the conversation, team messages included', async () => {
    const res = await getMessages(
      req(`/api/trips/${TRIP_IDS.bali}/messages`, { token: priya }),
      ctx({ id: TRIP_IDS.bali }),
    );
    const { messages } = await res.json();
    expect(messages.some((m: { sender: string }) => m.sender === 'avni')).toBe(true);
    expect(messages.some((m: { sender: string }) => m.sender === 'traveller')).toBe(true);
  });

  it('never suggests add-ons while an urgent ticket is open', async () => {
    await say(priya, 'Talk to a person', { intent: 'talk_to_person' });
    const r = await say(priya, 'any ideas for things to do?');
    expect(r.tools).toEqual(['list_addons']);
    expect(r.cards).toEqual([]);
  });
});
