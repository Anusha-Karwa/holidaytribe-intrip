import { z } from 'zod';
import { HELP_ISSUES, fallbackSeverity, helpSeverity, triage, type HelpIssue } from '@ht/shared';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route } from '@/lib/http';
import { createTicket, triageContext } from '@/lib/services/tickets';

const schema = z.object({
  tripId: z.guid(),
  issue: z.enum(Object.keys(HELP_ISSUES) as [HelpIssue, ...HelpIssue[]]).optional(),
  text: z.string().trim().max(2000).default(''),
  bookingId: z.guid().nullish(),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  clientMessageId: z.string().min(8).max(64).optional(),
  channel: z.enum(['app', 'sos']).default('app'),
});

/** Help sheet / SOS → ticket. Severity: rules first (issue base raised by the text). Idempotent on clientMessageId. */
export const POST = route(async (req) => {
  const claims = await requireAuth(req);
  const body = await parseJson(req, schema);
  const db = await getDb();
  const { trip } = await requireTripMember(db, claims, body.tripId);
  const ctx = await triageContext(db, trip);
  const t = triage(body.text, ctx);
  const severity = body.issue ? helpSeverity(body.issue, body.text, ctx) : fallbackSeverity(t);
  const topic = body.issue ? HELP_ISSUES[body.issue].topic : t.topic;
  const text = body.text || (body.issue ? HELP_ISSUES[body.issue].text : '');
  const { ticket, duplicate } = await createTicket(db, {
    trip,
    profileId: claims.sub,
    severity,
    topic,
    channel: body.issue === 'sos' ? 'sos' : body.channel,
    text,
    bookingId: body.bookingId,
    lat: body.lat,
    lng: body.lng,
    clientMessageId: body.clientMessageId,
    needsHuman: true,
    language: t.language === 'hi' ? 'hi' : 'en',
  });
  return json({ ticket, duplicate }, { status: duplicate ? 200 : 201 });
});
