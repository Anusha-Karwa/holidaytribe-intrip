import { and, asc, desc, eq, gte, inArray, ne } from 'drizzle-orm';
import {
  bookings,
  destinationKit,
  guardianEvents,
  messages,
  profiles,
  tickets,
  trips,
  type Db,
} from '@ht/db';
import { adapters } from '../adapters';
import { env } from '../env';
import {
  localHour,
  maxSeverity,
  triage,
  type Severity,
  type TicketChannel,
  type TriageContext,
} from '@ht/shared';
import { track } from './analytics';
import { tripNow, tripTiming } from './trips';

type Trip = typeof trips.$inferSelect;
type Ticket = typeof tickets.$inferSelect;

/** First-human-reply targets (BUILD_SPEC §10.1 / §10.5). */
export const SLA_MS: Record<Severity, number | null> = {
  SEV1: 60_000,
  SEV2: 10 * 60_000,
  SEV3: 2 * 60 * 60_000,
  SEV4: null,
};

/** Triage context from the trip's live state (trip-local hour, phase, booked names). */
export async function triageContext(
  db: Db,
  trip: Trip,
  extra: Partial<TriageContext> = {},
): Promise<TriageContext> {
  const now = await tripNow(db, trip.id);
  const rows = await db.select({ title: bookings.title }).from(bookings).where(eq(bookings.tripId, trip.id));
  // An unresolved Guardian issue (driver late, cancellation, rain decision) in the last 6 h → at least SEV2.
  const open = await db
    .select({ id: guardianEvents.id })
    .from(guardianEvents)
    .where(
      and(
        eq(guardianEvents.tripId, trip.id),
        inArray(guardianEvents.actionStatus, ['escalated']),
        gte(guardianEvents.detectedAt, new Date(now.getTime() - 6 * 3600_000)),
      ),
    )
    .limit(1);
  return {
    inTrip: tripTiming(trip, now).phase === 'in_trip',
    localHour: localHour(now, trip.timezone),
    bookedNames: rows.map((r) => r.title),
    openGuardianEvent: open.length > 0,
    ...extra,
  };
}

/** Local emergency number for the trip's destination (kit), default 112. */
export async function localEmergencyNumber(db: Db, trip: Trip): Promise<string> {
  const [kit] = await db
    .select({ content: destinationKit.content })
    .from(destinationKit)
    .where(and(eq(destinationKit.country, trip.destinationCountry), eq(destinationKit.section, 'emergency')))
    .limit(1);
  const nums = (kit?.content as { numbers?: { number: string }[] } | undefined)?.numbers;
  return nums?.[0]?.number ?? '112';
}

/** Fixed SEV1 safety reply — never written by the LLM (§10.1). */
export function sev1SafetyReply(emergencyNumber: string, lang: 'en' | 'hi' = 'en'): string {
  return lang === 'hi'
    ? `हमारी टीम को अभी सूचना दे दी गई है — 5 मिनट के अंदर कोई आपको कॉल करेगा। अगर कोई घायल है तो तुरंत ${emergencyNumber} पर कॉल करें।`
    : `I've alerted our team right now — someone will call you within 5 minutes. If anyone is hurt or in danger, call ${emergencyNumber} now.`;
}

export interface CreateTicketInput {
  trip: Trip;
  profileId: string | null;
  severity: Severity;
  topic: string;
  channel: TicketChannel;
  text: string;
  bookingId?: string | null;
  lat?: number | null;
  lng?: number | null;
  clientMessageId?: string | null;
  needsHuman?: boolean;
  aiSummary?: string | null;
  deliveredVia?: 'app' | 'sms';
  language?: 'en' | 'hi';
  /** Who the first message is from: the traveller (default) or a system note (e.g. an edit request). */
  firstSender?: 'traveller' | 'system';
}

/**
 * Create a ticket with the traveller's first message. Idempotent on `clientMessageId`
 * (outbox retries / double taps return the original ticket).
 */
export async function createTicket(
  db: Db,
  input: CreateTicketInput,
): Promise<{ ticket: Ticket; duplicate: boolean }> {
  if (input.clientMessageId) {
    const [dup] = await db
      .select({ ticketId: messages.ticketId })
      .from(messages)
      .where(eq(messages.clientMessageId, input.clientMessageId))
      .limit(1);
    if (dup?.ticketId) {
      const [t] = await db.select().from(tickets).where(eq(tickets.id, dup.ticketId)).limit(1);
      if (t) return { ticket: t, duplicate: true };
    }
  }
  const now = new Date();
  const sla = SLA_MS[input.severity];
  const human = input.needsHuman || input.severity === 'SEV1' || input.severity === 'SEV2';
  const [ticket] = await db
    .insert(tickets)
    .values({
      tripId: input.trip.id,
      openedBy: input.profileId,
      severity: input.severity,
      topic: input.topic,
      channel: input.channel,
      status: human ? 'waiting_human' : 'open',
      bookingId: input.bookingId ?? null,
      aiSummary: input.aiSummary ?? null,
      slaDueAt: sla && human ? new Date(now.getTime() + sla) : null,
      lastKnownLat: input.lat ?? null,
      lastKnownLng: input.lng ?? null,
    })
    .returning();
  await db.insert(messages).values({
    tripId: input.trip.id,
    ticketId: ticket!.id,
    sender: input.firstSender ?? 'traveller',
    senderProfileId: input.firstSender === 'system' ? null : input.profileId,
    body: input.text,
    clientMessageId: input.clientMessageId ?? null,
    deliveredVia: input.deliveredVia ?? 'app',
  });
  if (input.severity === 'SEV1') {
    await db.insert(messages).values({
      tripId: input.trip.id,
      ticketId: ticket!.id,
      sender: 'system',
      body: sev1SafetyReply(await localEmergencyNumber(db, input.trip), input.language),
      deliveredVia: input.deliveredVia ?? 'app',
    });
  }
  if (input.severity === 'SEV1') await pageOps(db, ticket!.id);
  await track(
    db,
    'ticket_created',
    { severity: input.severity, channel: input.channel, topic: input.topic },
    { profileId: input.profileId, tripId: input.trip.id },
  );
  return { ticket: ticket!, duplicate: false };
}

/** Append a traveller message; idempotent on clientMessageId. Re-triages and can raise severity. */
export async function addTravellerMessage(
  db: Db,
  ticket: Ticket,
  trip: Trip,
  input: { profileId: string; body: string; clientMessageId?: string | null; deliveredVia?: 'app' | 'sms' },
) {
  if (input.clientMessageId) {
    const [dup] = await db
      .select()
      .from(messages)
      .where(eq(messages.clientMessageId, input.clientMessageId))
      .limit(1);
    if (dup) return { message: dup, duplicate: true, ticket };
  }
  const [message] = await db
    .insert(messages)
    .values({
      tripId: trip.id,
      ticketId: ticket.id,
      sender: 'traveller',
      senderProfileId: input.profileId,
      body: input.body,
      clientMessageId: input.clientMessageId ?? null,
      deliveredVia: input.deliveredVia ?? 'app',
    })
    .returning();
  const t = triage(input.body, await triageContext(db, trip));
  let updated = ticket;
  const reopened = ticket.status === 'resolved';
  if ((t.severity && maxSeverity(t.severity, ticket.severity) !== ticket.severity) || reopened) {
    const severity = t.severity ? maxSeverity(t.severity, ticket.severity) : ticket.severity;
    const sla = SLA_MS[severity];
    [updated] = (await db
      .update(tickets)
      .set({
        severity,
        status:
          severity === 'SEV1' || severity === 'SEV2' ? 'waiting_human' : reopened ? 'open' : ticket.status,
        resolvedAt: null,
        slaDueAt: sla && !ticket.firstHumanReplyAt ? new Date(Date.now() + sla) : ticket.slaDueAt,
        updatedAt: new Date(),
      })
      .where(eq(tickets.id, ticket.id))
      .returning()) as [Ticket];
  }
  return { message: message!, duplicate: false, ticket: updated };
}

export async function getTicketWithMessages(db: Db, ticketId: string) {
  const [ticket] = await db.select().from(tickets).where(eq(tickets.id, ticketId)).limit(1);
  if (!ticket) return null;
  const msgs = await db
    .select({
      id: messages.id,
      sender: messages.sender,
      body: messages.body,
      uiCards: messages.uiCards,
      deliveredVia: messages.deliveredVia,
      clientMessageId: messages.clientMessageId,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(eq(messages.ticketId, ticketId))
    .orderBy(asc(messages.createdAt));
  return { ticket, messages: msgs };
}

export async function listTripTickets(db: Db, tripId: string, openOnly = false) {
  return db
    .select()
    .from(tickets)
    .where(
      openOnly ? and(eq(tickets.tripId, tripId), ne(tickets.status, 'resolved')) : eq(tickets.tripId, tripId),
    )
    .orderBy(desc(tickets.createdAt));
}

/**
 * Page the team for a SEV1 (§10.5): push to every ops/admin (mock push → notifications_log, shown in the
 * console) and the optional OPS_ALERT_WEBHOOK_URL. Never throws.
 */
export async function pageOps(db: Db, ticketId: string): Promise<void> {
  try {
    const [t] = await db
      .select({
        id: tickets.id,
        severity: tickets.severity,
        topic: tickets.topic,
        code: trips.code,
        summary: tickets.aiSummary,
      })
      .from(tickets)
      .innerJoin(trips, eq(trips.id, tickets.tripId))
      .where(eq(tickets.id, ticketId))
      .limit(1);
    if (!t) return;
    const staff = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(inArray(profiles.role, ['ops', 'admin']));
    const title = `${t.severity} · ${t.code} · ${t.topic.replace(/_/g, ' ')}`;
    const body = t.summary ?? 'A traveller needs help now.';
    await Promise.all(staff.map((p) => adapters().push.send(p.id, title, body, { ticketId, kind: 'page' })));
    const hook = env().OPS_ALERT_WEBHOOK_URL;
    if (hook) {
      void fetch(hook, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: `${title}: ${body}`, ticketId }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => {});
    }
    await track(db, 'ops_paged', { severity: t.severity }, { tripId: null });
  } catch (err) {
    console.warn('[page] failed', (err as Error).message);
  }
}
