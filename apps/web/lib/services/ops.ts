import { aliasedTable, and, desc, eq, gte, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { messages, profiles, smsLog, tickets, trips, type Db } from '@ht/db';
import { formatINR, type AuthClaims, type Severity, type UiCard } from '@ht/shared';
import { adapters } from '../adapters';
import { badRequest, forbidden, notFound } from '../http';
import { track } from './analytics';
import { pageOps, SLA_MS } from './tickets';

type Ticket = typeof tickets.$inferSelect;

const opener = aliasedTable(profiles, 'opener');
const assignee = aliasedTable(profiles, 'assignee');

/** Ops queue: open tickets (+ resolved in the last `resolvedHours`), SEV1 first, oldest first. */
export async function listQueue(db: Db, opts: { resolvedHours?: number } = {}) {
  const since = new Date(Date.now() - (opts.resolvedHours ?? 2) * 3600_000);
  const lastMsg = db
    .select({
      ticketId: messages.ticketId,
      lastAt: sql<Date>`max(${messages.createdAt})`.as('last_at'),
      lastTravellerAt:
        sql<Date | null>`max(case when ${messages.sender} = 'traveller' then ${messages.createdAt} end)`.as(
          'last_traveller_at',
        ),
      count: sql<number>`count(*)::int`.as('count'),
    })
    .from(messages)
    .groupBy(messages.ticketId)
    .as('last_msg');
  const rows = await db
    .select({
      id: tickets.id,
      severity: tickets.severity,
      status: tickets.status,
      topic: tickets.topic,
      channel: tickets.channel,
      aiSummary: tickets.aiSummary,
      slaDueAt: tickets.slaDueAt,
      slaBreached: tickets.slaBreached,
      firstHumanReplyAt: tickets.firstHumanReplyAt,
      createdAt: tickets.createdAt,
      updatedAt: tickets.updatedAt,
      resolvedAt: tickets.resolvedAt,
      tripId: trips.id,
      tripCode: trips.code,
      destination: trips.destinationCountry,
      travellerName: opener.fullName,
      travellerPhone: opener.phone,
      assignedTo: tickets.assignedTo,
      assigneeName: assignee.fullName,
      lastMessageAt: lastMsg.lastAt,
      lastTravellerAt: lastMsg.lastTravellerAt,
      messageCount: lastMsg.count,
    })
    .from(tickets)
    .innerJoin(trips, eq(trips.id, tickets.tripId))
    .leftJoin(opener, eq(opener.id, tickets.openedBy))
    .leftJoin(assignee, eq(assignee.id, tickets.assignedTo))
    .leftJoin(lastMsg, eq(lastMsg.ticketId, tickets.id))
    .where(or(ne(tickets.status, 'resolved'), gte(tickets.resolvedAt, since)))
    .orderBy(tickets.severity, tickets.createdAt)
    .limit(200);
  return rows.map((r) => ({
    ...r,
    // Waiting for a person = no human reply yet and not resolved.
    waitingSince: r.status !== 'resolved' && !r.firstHumanReplyAt ? r.createdAt : null,
  }));
}

async function loadTicket(db: Db, id: string): Promise<Ticket> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('Ticket not found.');
  const [t] = await db.select().from(tickets).where(eq(tickets.id, id)).limit(1);
  if (!t) throw notFound('Ticket not found.');
  return t;
}

/** Ticket view for ops: ticket, trip, traveller, assignee, all messages (incl. tool calls), SMS log. */
export async function getOpsTicket(db: Db, id: string) {
  const ticket = await loadTicket(db, id);
  const [trip] = await db.select().from(trips).where(eq(trips.id, ticket.tripId)).limit(1);
  const [traveller] = ticket.openedBy
    ? await db
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          phone: profiles.phone,
          preferredLanguage: profiles.preferredLanguage,
          lastSeenAt: profiles.lastSeenAt,
          lastLat: profiles.lastLat,
          lastLng: profiles.lastLng,
          travelCreditPaise: profiles.travelCreditPaise,
          emergencyContactName: profiles.emergencyContactName,
          emergencyContactPhone: profiles.emergencyContactPhone,
        })
        .from(profiles)
        .where(eq(profiles.id, ticket.openedBy))
        .limit(1)
    : [];
  const [assigneeRow] = ticket.assignedTo
    ? await db
        .select({ id: profiles.id, fullName: profiles.fullName })
        .from(profiles)
        .where(eq(profiles.id, ticket.assignedTo))
        .limit(1)
    : [];
  // The chat around the ticket: its own messages plus the traveller's recent Avni chat (context).
  const since = new Date(ticket.createdAt.getTime() - 30 * 60_000);
  const msgs = await db
    .select({
      id: messages.id,
      ticketId: messages.ticketId,
      sender: messages.sender,
      senderProfileId: messages.senderProfileId,
      senderName: profiles.fullName,
      body: messages.body,
      uiCards: messages.uiCards,
      toolCalls: messages.toolCalls,
      deliveredVia: messages.deliveredVia,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .leftJoin(profiles, eq(profiles.id, messages.senderProfileId))
    .where(
      or(
        eq(messages.ticketId, ticket.id),
        and(
          eq(messages.tripId, ticket.tripId),
          isNull(messages.ticketId),
          gte(messages.createdAt, since),
          ticket.openedBy
            ? or(eq(messages.senderProfileId, ticket.openedBy), ne(messages.sender, 'traveller'))
            : undefined,
        ),
      ),
    )
    .orderBy(messages.createdAt)
    .limit(300);
  const sms = await db
    .select()
    .from(smsLog)
    .where(eq(smsLog.ticketId, ticket.id))
    .orderBy(desc(smsLog.createdAt))
    .limit(50);
  return {
    ticket,
    trip: trip!,
    traveller: traveller ?? null,
    assignee: assigneeRow ?? null,
    messages: msgs,
    sms,
  };
}

async function staffName(db: Db, staff: AuthClaims): Promise<string> {
  const [p] = await db
    .select({ name: profiles.fullName })
    .from(profiles)
    .where(eq(profiles.id, staff.sub))
    .limit(1);
  return p?.name ?? 'Holiday Tribe team';
}

const firstName = (n: string) => n.split(' ')[0] ?? n;

/** Claim: assign to me, the ticket becomes `human_active` (Avni goes quiet) and the app shows who joined. */
export async function claimTicket(db: Db, id: string, staff: AuthClaims) {
  const t = await loadTicket(db, id);
  if (t.status === 'resolved') throw badRequest('This ticket is resolved. Reopen it by replying.');
  const name = await staffName(db, staff);
  const [updated] = await db
    .update(tickets)
    .set({ assignedTo: staff.sub, status: 'human_active', updatedAt: new Date() })
    .where(eq(tickets.id, id))
    .returning();
  if (t.assignedTo !== staff.sub) {
    const card: UiCard = {
      type: 'escalation_card',
      ticketId: id,
      severity: t.severity,
      agentName: name,
      slaMinutes: null,
    };
    await db.insert(messages).values({
      tripId: t.tripId,
      ticketId: id,
      sender: 'system',
      body: `${firstName(name)} from Holiday Tribe has joined the chat.`,
      uiCards: [card],
    });
  }
  return updated!;
}

/**
 * Reply to the traveller. Shows in the app chat as "Holiday Tribe team"; SMS tickets (or `viaSms`) also go
 * out by SMS. The first human reply stops the SLA clock.
 */
export async function replyTicket(
  db: Db,
  id: string,
  staff: AuthClaims,
  input: { body: string; viaSms?: boolean },
) {
  const t = await loadTicket(db, id);
  const body = input.body.trim();
  if (!body) throw badRequest('Write a reply first.');
  const now = new Date();
  const sendSms = input.viaSms || t.channel === 'sms';
  const [msg] = await db
    .insert(messages)
    .values({
      tripId: t.tripId,
      ticketId: id,
      sender: 'ops',
      senderProfileId: staff.sub,
      body,
      deliveredVia: sendSms ? 'sms' : 'app',
    })
    .returning();
  const firstReply = !t.firstHumanReplyAt;
  const [updated] = await db
    .update(tickets)
    .set({
      status: 'human_active',
      assignedTo: t.assignedTo ?? staff.sub,
      firstHumanReplyAt: t.firstHumanReplyAt ?? now,
      resolvedAt: null,
      updatedAt: now,
    })
    .where(eq(tickets.id, id))
    .returning();
  if (firstReply) {
    await track(
      db,
      'human_first_reply',
      { severity: t.severity, seconds: Math.round((now.getTime() - t.createdAt.getTime()) / 1000) },
      { profileId: staff.sub, tripId: t.tripId },
    );
  }
  if (t.openedBy) {
    const [p] = await db
      .select({ phone: profiles.phone })
      .from(profiles)
      .where(eq(profiles.id, t.openedBy))
      .limit(1);
    if (sendSms && p?.phone) {
      await adapters().sms.send(p.phone, `Holiday Tribe: ${body}`.slice(0, 600), { ticketId: id });
    }
    await adapters().push.send(t.openedBy, 'Holiday Tribe team', body.slice(0, 140), {
      ticketId: id,
      tripId: t.tripId,
      kind: 'ops_reply',
    });
  }
  return { message: msg!, ticket: updated! };
}

export async function resolveTicket(db: Db, id: string, staff: AuthClaims, note?: string) {
  const t = await loadTicket(db, id);
  const now = new Date();
  const [updated] = await db
    .update(tickets)
    .set({ status: 'resolved', resolvedAt: now, assignedTo: t.assignedTo ?? staff.sub, updatedAt: now })
    .where(eq(tickets.id, id))
    .returning();
  await db.insert(messages).values({
    tripId: t.tripId,
    ticketId: id,
    sender: 'system',
    body: note?.trim() || 'The team marked this as sorted. Reply here any time if you still need help.',
  });
  await track(
    db,
    'ticket_resolved',
    { severity: t.severity, minutes: Math.round((now.getTime() - t.createdAt.getTime()) / 60_000) },
    { profileId: staff.sub, tripId: t.tripId },
  );
  return updated!;
}

/** Escalate to SEV1: new 60 s SLA if nobody has replied yet, page the team. */
export async function escalateTicket(db: Db, id: string, staff: AuthClaims) {
  const t = await loadTicket(db, id);
  const now = new Date();
  const [updated] = await db
    .update(tickets)
    .set({
      severity: 'SEV1',
      status: t.status === 'human_active' ? 'human_active' : 'waiting_human',
      slaDueAt: t.firstHumanReplyAt ? t.slaDueAt : new Date(now.getTime() + SLA_MS.SEV1!),
      slaBreached: false,
      resolvedAt: null,
      updatedAt: now,
    })
    .where(eq(tickets.id, id))
    .returning();
  await track(db, 'ticket_escalated', { from: t.severity }, { profileId: staff.sub, tripId: t.tripId });
  await pageOps(db, id);
  return updated!;
}

/** Send an SMS to the traveller (also kept in the ticket chat, delivered via SMS). */
export async function smsTraveller(db: Db, id: string, staff: AuthClaims, body: string) {
  const t = await loadTicket(db, id);
  if (!t.openedBy) throw badRequest('This ticket has no traveller phone.');
  const [p] = await db
    .select({ phone: profiles.phone })
    .from(profiles)
    .where(eq(profiles.id, t.openedBy))
    .limit(1);
  if (!p?.phone) throw badRequest('The traveller has no phone number on file.');
  return replyTicket(db, id, staff, { body, viaSms: true });
}

/** Ops can give up to ₹5,000 goodwill credit per ticket action; admins more. */
export const OPS_CREDIT_LIMIT_PAISE = 500_000;

export async function goodwillCredit(
  db: Db,
  id: string,
  staff: AuthClaims,
  input: { amountPaise: number; reason?: string },
) {
  const t = await loadTicket(db, id);
  if (!t.openedBy) throw badRequest('This ticket has no traveller to credit.');
  if (input.amountPaise > OPS_CREDIT_LIMIT_PAISE && staff.role !== 'admin') {
    throw forbidden(`Credits above ${formatINR(OPS_CREDIT_LIMIT_PAISE)} need an admin.`, 'credit_limit');
  }
  const [p] = await db
    .update(profiles)
    .set({
      travelCreditPaise: sql`${profiles.travelCreditPaise} + ${input.amountPaise}`,
      updatedAt: new Date(),
    })
    .where(eq(profiles.id, t.openedBy))
    .returning({ travelCreditPaise: profiles.travelCreditPaise });
  const amount = formatINR(input.amountPaise);
  await db.insert(messages).values({
    tripId: t.tripId,
    ticketId: id,
    sender: 'ops',
    senderProfileId: staff.sub,
    body: `We've added ${amount} travel credit to your account${input.reason ? ` — ${input.reason}` : ''}. Sorry for the trouble.`,
  });
  await track(
    db,
    'goodwill_credit',
    { amountPaise: input.amountPaise },
    { profileId: staff.sub, tripId: t.tripId },
  );
  return { travelCreditPaise: p!.travelCreditPaise };
}

/**
 * SLA sweep (cron + console poll): mark tickets whose first-reply target passed without a human reply as
 * breached, and re-page SEV1/SEV2.
 */
export async function sweepSla(db: Db, now = new Date()) {
  const due = await db
    .select()
    .from(tickets)
    .where(
      and(
        ne(tickets.status, 'resolved'),
        isNull(tickets.firstHumanReplyAt),
        eq(tickets.slaBreached, false),
        lt(tickets.slaDueAt, now),
      ),
    );
  if (!due.length) return { breached: 0, paged: 0 };
  await db
    .update(tickets)
    .set({ slaBreached: true, updatedAt: now })
    .where(
      inArray(
        tickets.id,
        due.map((t) => t.id),
      ),
    );
  let paged = 0;
  for (const t of due) {
    await track(db, 'sla_breached', { severity: t.severity }, { tripId: t.tripId });
    if ((['SEV1', 'SEV2'] as Severity[]).includes(t.severity)) {
      await pageOps(db, t.id);
      paged++;
    }
  }
  return { breached: due.length, paged };
}
