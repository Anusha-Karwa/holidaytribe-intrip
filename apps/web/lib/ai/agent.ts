import { and, desc, eq, gte, inArray, isNull, like, ne, not, or } from 'drizzle-orm';
import { guardianEvents, messages, profiles, tickets, tripMembers, trips, type Db } from '@ht/db';
import { isHumanRequest, triage, type ChatEvent, type ChatRequest, type UiCard } from '@ht/shared';
import { adapters, type ChatMessage } from '../adapters';
import { track } from '../services/analytics';
import { handleTravellerFixedIt } from '../services/guardian';
import {
  addTravellerMessage,
  createTicket,
  localEmergencyNumber,
  pageOps,
  sev1SafetyReply,
  SLA_MS,
} from '../services/tickets';
import { loadAvniCtx, promptVars, type AvniCtx } from './context';
import { renderAvniPrompt } from './prompts/avni';
import { escalate, executeTool, TOOL_DECLARATIONS } from './tools';

type Trip = typeof trips.$inferSelect;
type Member = typeof tripMembers.$inferSelect;

export const MAX_ROUNDS = 6;
export const TURN_TIMEOUT_MS = 20_000;
export const HISTORY_LIMIT = 20;
const UNHELPFUL = /^I'm not sure about that one|^Sorry, I couldn't answer/;

export const APOLOGY = {
  en: "Sorry, I couldn't answer that just now. Tap “Talk to a person” and our team will help.",
  hi: 'माफ़ कीजिए, अभी जवाब नहीं दे पाई। “Talk to a person” दबाएँ, हमारी टीम मदद करेगी।',
};

export interface TurnInput {
  trip: Trip;
  profileId: string;
  member: Member | null;
  staff: boolean;
  req: ChatRequest;
}

/** Words streamed one by one so fixed replies feel like the rest of the chat. */
function* words(text: string): Generator<ChatEvent> {
  for (const w of text.split(/(?<= )/)) yield { type: 'text', delta: w };
}

async function saveAvni(
  db: Db,
  tripId: string,
  body: string,
  cards: UiCard[],
  toolCalls: unknown[],
  ticketId: string | null = null,
  sender: 'avni' | 'system' = 'avni',
) {
  const [m] = await db
    .insert(messages)
    .values({
      tripId,
      ticketId,
      sender,
      body,
      uiCards: cards.length ? cards : null,
      toolCalls: toolCalls.length ? toolCalls : null,
    })
    .returning({ id: messages.id });
  return m!.id;
}

/** Last N chat messages as model history (traveller → user; Avni → model; team → model, labelled). */
async function history(db: Db, c: AvniCtx): Promise<ChatMessage[]> {
  const rows = await db
    .select({ sender: messages.sender, body: messages.body, senderProfileId: messages.senderProfileId })
    .from(messages)
    .where(and(eq(messages.tripId, c.trip.id), or(isNull(messages.ticketId), ne(messages.sender, 'system'))))
    .orderBy(desc(messages.createdAt))
    .limit(HISTORY_LIMIT);
  return rows
    .reverse()
    .filter((m) => m.body)
    .map((m): ChatMessage =>
      m.sender === 'traveller'
        ? {
            role: 'user',
            text:
              m.senderProfileId && m.senderProfileId !== c.profile.id
                ? `[another traveller on this trip] ${m.body}`
                : m.body,
          }
        : { role: 'model', text: m.sender === 'avni' ? m.body : `[Holiday Tribe team] ${m.body}` },
    );
}

async function recentSignals(db: Db, c: AvniCtx) {
  const rows = await db
    .select({ sender: messages.sender, body: messages.body })
    .from(messages)
    .where(and(eq(messages.tripId, c.trip.id), isNull(messages.ticketId)))
    .orderBy(desc(messages.createdAt))
    .limit(10);
  const traveller = rows.filter((r) => r.sender === 'traveller');
  const avni = rows.filter((r) => r.sender === 'avni').slice(0, 2);
  return {
    priorHumanRequests: traveller.filter((r) => isHumanRequest(r.body)).length,
    unhelpfulTurns: avni.length === 2 && avni.every((r) => UNHELPFUL.test(r.body)) ? 2 : 0,
  };
}

/**
 * One Avni turn (BUILD_SPEC §10.4 agent loop). Yields NDJSON events; saves messages; logs tokens.
 * Avni never applies a change — tools only quote; the traveller's tap applies.
 */
export async function* runAvniTurn(db: Db, input: TurnInput): AsyncGenerator<ChatEvent> {
  const { trip, req } = input;

  // Idempotent on clientMessageId (double taps, retries).
  const [dup] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.clientMessageId, req.clientMessageId))
    .limit(1);
  if (dup) {
    yield { type: 'done', messageId: dup.id };
    return;
  }

  const c = await loadAvniCtx(db, trip, input.profileId, input.member, input.staff);
  const signals = await recentSignals(db, c);
  const [openGuardian] = await db
    .select({ id: guardianEvents.id })
    .from(guardianEvents)
    .where(
      and(
        eq(guardianEvents.tripId, trip.id),
        gte(guardianEvents.detectedAt, new Date(c.now.getTime() - 3 * 3600_000)),
        inArray(guardianEvents.actionStatus, ['needs_traveller', 'escalated']),
      ),
    )
    .limit(1);
  const ctx = {
    inTrip: (await promptVars(c)).phase === 'in_trip',
    localHour: Number(
      new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: trip.timezone }).format(
        c.now,
      ),
    ),
    bookedNames: [],
    openGuardianEvent: !!openGuardian,
    ...signals,
  };
  const t = triage(req.message, ctx);
  c.language = t.language;
  const lang = t.language === 'hi' ? 'hi' : 'en';
  const wantsHuman = req.intent === 'talk_to_person' || t.needsHuman;

  // A person from the team is handling this traveller's ticket: Avni stays quiet (§10.4 step 5).
  const [active] = await db
    .select()
    .from(tickets)
    .where(
      and(
        eq(tickets.tripId, trip.id),
        eq(tickets.openedBy, c.profile.id),
        eq(tickets.status, 'human_active'),
      ),
    )
    .orderBy(desc(tickets.updatedAt))
    .limit(1);
  if (active) {
    const r = await addTravellerMessage(db, active, trip, {
      profileId: c.profile.id,
      body: req.message,
      clientMessageId: req.clientMessageId,
    });
    yield { type: 'start', messageId: r.message.id };
    yield { type: 'done', messageId: r.message.id, ticketId: active.id, severity: r.ticket.severity };
    return;
  }

  // Guardian: "we took a taxi" after a driver alert → cancel pending actions, refund check (§11).
  const fixed = await handleTravellerFixedIt(db, trip, c.profile.id, req.message);
  if (fixed) {
    await db.insert(messages).values({
      tripId: trip.id,
      sender: 'traveller',
      senderProfileId: c.profile.id,
      body: req.message,
      clientMessageId: req.clientMessageId,
    });
    yield { type: 'start', messageId: req.clientMessageId };
    yield* words(fixed);
    const id = await saveAvni(db, trip.id, fixed, [], [{ name: 'guardian_traveller_fixed' }]);
    yield { type: 'done', messageId: id };
    return;
  }

  // SEV1: skip the model. Ticket + page + fixed safety reply (§10.1).
  if (t.severity === 'SEV1' && !t.askModel) {
    yield { type: 'start', messageId: req.clientMessageId };
    const since = new Date(c.now.getTime() - 6 * 3600_000);
    const [existing] = await db
      .select()
      .from(tickets)
      .where(
        and(
          eq(tickets.tripId, trip.id),
          eq(tickets.openedBy, c.profile.id),
          ne(tickets.status, 'resolved'),
          gte(tickets.createdAt, since),
        ),
      )
      .orderBy(desc(tickets.createdAt))
      .limit(1);
    let ticketId: string;
    let safety: string;
    if (existing) {
      await addTravellerMessage(db, existing, trip, {
        profileId: c.profile.id,
        body: req.message,
        clientMessageId: req.clientMessageId,
      });
      await db
        .update(tickets)
        .set({
          severity: 'SEV1',
          status: 'waiting_human',
          slaDueAt: existing.firstHumanReplyAt ? existing.slaDueAt : new Date(Date.now() + SLA_MS.SEV1!),
        })
        .where(eq(tickets.id, existing.id));
      safety = sev1SafetyReply(await localEmergencyNumber(db, trip), lang);
      await saveAvni(db, trip.id, safety, [], [], existing.id, 'system');
      await pageOps(db, existing.id);
      ticketId = existing.id;
    } else {
      const { ticket } = await createTicket(db, {
        trip,
        profileId: c.profile.id,
        severity: 'SEV1',
        topic: t.topic,
        channel: 'app',
        text: req.message,
        clientMessageId: req.clientMessageId,
        aiSummary: `SEV1 from chat (${t.reasons.join('; ')}): "${req.message.slice(0, 160)}"`,
        language: lang,
      });
      ticketId = ticket.id;
      safety = sev1SafetyReply(await localEmergencyNumber(db, trip), lang);
    }
    const [agent] = await db
      .select({ name: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.role, 'ops'))
      .limit(1);
    const first = agent?.name.split(' ')[0] ?? 'Our team';
    const joining =
      lang === 'hi' ? `${first} हमारी टीम से अभी जुड़ रहे हैं।` : `${first} from our team is joining now.`;
    const card: UiCard = {
      type: 'escalation_card',
      ticketId,
      severity: 'SEV1',
      agentName: null,
      slaMinutes: 1,
    };
    yield* words(`${safety} ${joining}`);
    yield { type: 'card', card };
    const id = await saveAvni(
      db,
      trip.id,
      joining,
      [card],
      [{ name: 'sev1_fixed_reply', reasons: t.reasons }],
    );
    await track(db, 'avni_sev1', { topic: t.topic }, { profileId: c.profile.id, tripId: trip.id });
    yield { type: 'done', messageId: id, ticketId, severity: 'SEV1' };
    return;
  }

  // Normal turn: the model with tools.
  const [userMsg] = await db
    .insert(messages)
    .values({
      tripId: trip.id,
      sender: 'traveller',
      senderProfileId: c.profile.id,
      body: req.message,
      clientMessageId: req.clientMessageId,
    })
    .returning({ id: messages.id });
  yield { type: 'start', messageId: userMsg!.id };

  const llm = adapters().llm;
  const system = renderAvniPrompt(await promptVars(c));
  const convo = await history(db, c);
  const cards: UiCard[] = [];
  const toolCalls: { name: string; args: Record<string, unknown> }[] = [];
  const usage = { input: 0, output: 0, model: llm.name };
  let reply = '';
  let ticketId: string | null = null;
  let severity: string | null = t.severity;
  const deadline = Date.now() + TURN_TIMEOUT_MS;

  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      if (Date.now() > deadline) throw new Error('turn_timeout');
      const calls: { id: string; name: string; args: Record<string, unknown> }[] = [];
      let roundText = '';
      let raw: unknown;
      let blocked = false;
      for await (const chunk of llm.chatStream({ system, messages: convo, tools: TOOL_DECLARATIONS })) {
        if (Date.now() > deadline) throw new Error('turn_timeout');
        if (chunk.type === 'text') {
          roundText += chunk.delta;
          reply += chunk.delta;
          yield { type: 'text', delta: chunk.delta };
        } else if (chunk.type === 'function_call') calls.push(chunk);
        else if (chunk.type === 'model_turn') raw = chunk.raw;
        else if (chunk.type === 'usage') {
          usage.input += chunk.inputTokens;
          usage.output += chunk.outputTokens;
          usage.model = chunk.model;
        } else if (chunk.type === 'blocked') blocked = true;
      }
      if (blocked) {
        // Never leave a traveller blocked by a safety filter: hand to a person.
        const e = await escalate(
          c,
          t.severity ?? 'SEV2',
          t.topic,
          `Model response blocked; traveller wrote: "${req.message.slice(0, 160)}"`,
          null,
        );
        ticketId = e.ticketId ?? null;
        severity = e.severity ?? severity;
        for (const card of e.cards ?? []) cards.push(card);
        const line =
          lang === 'hi' ? 'मैं आपको अभी हमारी टीम से जोड़ रही हूँ।' : "I'm bringing in a person from our team now.";
        reply += line;
        yield* words(line);
        for (const card of e.cards ?? []) yield { type: 'card', card };
        break;
      }
      convo.push(
        calls.length
          ? {
              role: 'model',
              raw,
              text: roundText,
              toolName: calls[0]!.name,
              toolArgs: calls[0]!.args,
              toolCallId: calls[0]!.id,
            }
          : { role: 'model', raw, text: roundText },
      );
      if (!calls.length) break;
      for (const call of calls) {
        yield { type: 'tool', name: call.name };
        toolCalls.push({ name: call.name, args: call.args });
        let out;
        try {
          out = await executeTool(c, call.name, call.args ?? {});
        } catch (err) {
          console.warn('[avni] tool failed', call.name, (err as Error).message);
          out = {
            result: {
              error: 'tool_failed',
              instruction: 'Tell the traveller you are checking with the team, and call escalate_to_human.',
            },
          };
        }
        if ('ticketId' in out && out.ticketId) ticketId = out.ticketId;
        if ('severity' in out && out.severity) severity = out.severity;
        for (const card of out.cards ?? []) {
          cards.push(card);
          yield { type: 'card', card };
        }
        convo.push({ role: 'tool', toolName: call.name, toolCallId: call.id, toolResult: out.result });
      }
    }

    // Rule 6 safety net: a request for a person always reaches a person.
    if (wantsHuman && !toolCalls.some((x) => x.name === 'escalate_to_human')) {
      const e = await escalate(
        c,
        t.severity ?? 'SEV2',
        'human_request',
        `Traveller asked for a person: "${req.message.slice(0, 160)}"`,
        null,
      );
      ticketId = e.ticketId ?? null;
      severity = e.severity ?? severity;
      for (const card of e.cards ?? []) {
        cards.push(card);
        yield { type: 'card', card };
      }
      if (!reply) {
        const line =
          lang === 'hi'
            ? 'मैं आपको अभी हमारी टीम से जोड़ रही हूँ।'
            : "I'm connecting you to our team now. You don't need to repeat anything.";
        reply = line;
        yield* words(line);
      }
    }
    if (!reply.trim()) {
      reply = APOLOGY[lang];
      yield* words(reply);
    }
  } catch (err) {
    console.warn('[avni] turn failed', (err as Error).message);
    await track(
      db,
      'llm_error',
      { message: (err as Error).message.slice(0, 120), model: usage.model },
      { profileId: c.profile.id, tripId: trip.id },
    );
    const line = APOLOGY[lang];
    reply = reply ? `${reply}\n\n${line}` : line;
    yield* words(reply === line ? line : `\n\n${line}`);
  }

  const id = await saveAvni(db, trip.id, reply.trim(), cards, toolCalls);
  await track(
    db,
    'llm_tokens',
    { model: usage.model, input: usage.input, output: usage.output, tools: toolCalls.map((x) => x.name) },
    { profileId: c.profile.id, tripId: trip.id },
  );
  yield {
    type: 'done',
    messageId: id,
    ticketId,
    severity,
    usage: { input: usage.input, output: usage.output },
  };
}

/** Chat history for the app (Avni chat + team replies), oldest first. */
/** The latest 200 chat messages (oldest first), optionally only those since `since`. */
export async function listMessages(db: Db, tripId: string, since?: Date) {
  const rows = await db
    .select({
      id: messages.id,
      sender: messages.sender,
      body: messages.body,
      uiCards: messages.uiCards,
      ticketId: messages.ticketId,
      deliveredVia: messages.deliveredVia,
      clientMessageId: messages.clientMessageId,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(
      and(
        eq(messages.tripId, tripId),
        since ? gte(messages.createdAt, since) : undefined,
        // Internal ticket notes (edit requests) live in the ticket, not the chat thread.
        not(and(eq(messages.sender, 'system'), like(messages.body, 'Edit request:%'))!),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(200);
  return rows.reverse();
}
