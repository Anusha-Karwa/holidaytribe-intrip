import { createHash } from 'node:crypto';
import { and, desc, eq, gte, ne, or } from 'drizzle-orm';
import { profiles, smsLog, tickets, tripMembers, trips, type Db } from '@ht/db';
import {
  detectTopic,
  fallbackSeverity,
  HELP_ISSUES,
  maxSeverity,
  parseSupportSms,
  triage,
  type HelpIssue,
  type Severity,
} from '@ht/shared';
import type { InboundSms } from '../adapters/types';
import { adapters } from '../adapters';
import { track } from './analytics';
import { addTravellerMessage, createTicket, pageOps, SLA_MS, triageContext } from './tickets';
import { tripNow, tripTiming } from './trips';

type Trip = typeof trips.$inferSelect;

/** Last 10 digits: matches +91 98100 00001, 09810000001 and 9810000001. */
export const phoneKey = (p: string) => p.replace(/\D/g, '').slice(-10);

async function findProfileByPhone(db: Db, phone: string) {
  const key = phoneKey(phone);
  if (key.length < 8) return null;
  const rows = await db.select().from(profiles).where(eq(profiles.role, 'traveller'));
  return rows.find((p) => p.phone && phoneKey(p.phone) === key) ?? null;
}

/** Find the trip: explicit code first, else the sender's current (in-trip, then upcoming) trip. */
async function findTrip(db: Db, code: string | null, profileId: string | null): Promise<Trip | null> {
  if (code) {
    const [t] = await db.select().from(trips).where(eq(trips.code, code)).limit(1);
    if (t) return t;
  }
  if (!profileId) return null;
  const rows = await db
    .select({ trip: trips })
    .from(tripMembers)
    .innerJoin(trips, eq(trips.id, tripMembers.tripId))
    .where(eq(tripMembers.profileId, profileId))
    .orderBy(desc(trips.startDate));
  const scored = await Promise.all(
    rows.map(async ({ trip }) => ({ trip, phase: tripTiming(trip, await tripNow(db, trip.id)).phase })),
  );
  return (
    scored.find((s) => s.phase === 'in_trip')?.trip ??
    scored.find((s) => s.phase === 'pre_trip')?.trip ??
    scored[0]?.trip ??
    null
  );
}

function isHelpIssue(v: string | null): v is HelpIssue {
  return !!v && v in HELP_ISSUES;
}

export interface InboundResult {
  matched: boolean;
  ticketId: string | null;
  severity: Severity | null;
  created: boolean;
  duplicate: boolean;
}

/**
 * Inbound SMS (BUILD_SPEC §10.6): parse the `HT {code} | {issue} | {sev} | Loc … | text | Ph …` format
 * (tolerating free text), find the trip by code or phone, create or append a ticket (channel `sms`),
 * severity from the message or triage, and send a short acknowledgement.
 */
export async function handleInboundSms(
  db: Db,
  sms: InboundSms,
  opts: { ack?: boolean } = {},
): Promise<InboundResult> {
  const parsed = parseSupportSms(sms.body);
  const profile =
    (await findProfileByPhone(db, sms.from)) ??
    (parsed.phone ? await findProfileByPhone(db, parsed.phone) : null);
  const trip = await findTrip(db, parsed.tripCode, profile?.id ?? null);

  // De-dup provider retries: provider id, else sender + body + minute.
  const minute = Math.floor(Date.now() / 60_000);
  const clientMessageId = `sms:${
    sms.providerId ??
    createHash('sha1')
      .update(`${phoneKey(sms.from)}|${sms.body}|${minute}`)
      .digest('hex')
      .slice(0, 24)
  }`;

  if (!trip) {
    await db.insert(smsLog).values({ direction: 'in', phone: sms.from, body: sms.body });
    await track(db, 'sms_inbound_unmatched', {});
    if (opts.ack !== false) {
      await adapters().sms.send(
        sms.from,
        'Holiday Tribe: we got your message but could not find your trip. Please call our 24x7 line, or reply with your trip code (e.g. HT-BALI-2412).',
      );
    }
    return { matched: false, ticketId: null, severity: null, created: false, duplicate: false };
  }

  const text = parsed.text || (isHelpIssue(parsed.issueType) ? HELP_ISSUES[parsed.issueType].text : sms.body);
  const ctx = await triageContext(db, trip);
  const t = triage(text, ctx);
  let severity: Severity = parsed.severity ?? fallbackSeverity(t);
  if (isHelpIssue(parsed.issueType))
    severity = maxSeverity(severity, HELP_ISSUES[parsed.issueType].severity as Severity);
  if (t.severity) severity = maxSeverity(severity, t.severity);
  const topic = isHelpIssue(parsed.issueType) ? HELP_ISSUES[parsed.issueType].topic : detectTopic(text);

  // Append to this traveller's open ticket from the last 6 h, if any.
  const since = new Date(Date.now() - 6 * 3600_000);
  const [open] = profile
    ? await db
        .select()
        .from(tickets)
        .where(
          and(
            eq(tickets.tripId, trip.id),
            eq(tickets.openedBy, profile.id),
            ne(tickets.status, 'resolved'),
            gte(tickets.createdAt, since),
            or(eq(tickets.channel, 'sms'), eq(tickets.channel, 'sos'), eq(tickets.channel, 'app')),
          ),
        )
        .orderBy(desc(tickets.createdAt))
        .limit(1)
    : [];

  let ticketId: string;
  let created = false;
  let duplicate: boolean;
  let finalSeverity: Severity = severity;
  if (open) {
    const r = await addTravellerMessage(db, open, trip, {
      profileId: profile!.id,
      body: text,
      clientMessageId,
      deliveredVia: 'sms',
    });
    duplicate = r.duplicate;
    finalSeverity = maxSeverity(r.ticket.severity, severity);
    if (finalSeverity !== r.ticket.severity || parsed.lat != null) {
      const sla = SLA_MS[finalSeverity];
      await db
        .update(tickets)
        .set({
          severity: finalSeverity,
          status: r.ticket.status === 'human_active' ? 'human_active' : 'waiting_human',
          slaDueAt: !r.ticket.firstHumanReplyAt && sla ? new Date(Date.now() + sla) : r.ticket.slaDueAt,
          lastKnownLat: parsed.lat ?? r.ticket.lastKnownLat,
          lastKnownLng: parsed.lng ?? r.ticket.lastKnownLng,
          updatedAt: new Date(),
        })
        .where(eq(tickets.id, open.id));
      if (finalSeverity === 'SEV1' && open.severity !== 'SEV1') await pageOps(db, open.id);
    }
    ticketId = open.id;
  } else {
    const r = await createTicket(db, {
      trip,
      profileId: profile?.id ?? null,
      severity,
      topic,
      channel: 'sms',
      text,
      lat: parsed.lat,
      lng: parsed.lng,
      clientMessageId,
      needsHuman: true,
      deliveredVia: 'sms',
      language: t.language === 'hi' ? 'hi' : 'en',
      aiSummary: `By SMS from ${profile?.fullName ?? sms.from}${parsed.lat != null ? ` at ${parsed.lat},${parsed.lng}` : ''}: ${text.slice(0, 160)}`,
    });
    ticketId = r.ticket.id;
    created = !r.duplicate;
    duplicate = r.duplicate;
  }
  if (!duplicate) {
    await db.insert(smsLog).values({ direction: 'in', phone: sms.from, body: sms.body, ticketId });
    if (opts.ack !== false) {
      const when =
        finalSeverity === 'SEV1'
          ? 'Someone will call you within 5 minutes. If anyone is hurt, call the local emergency number now.'
          : finalSeverity === 'SEV2'
            ? 'A person will reply within 10 minutes.'
            : 'A person will reply soon.';
      await adapters().sms.send(sms.from, `Holiday Tribe: got it (${trip.code}). ${when}`, { ticketId });
    }
  }
  return { matched: true, ticketId, severity: finalSeverity, created, duplicate };
}
