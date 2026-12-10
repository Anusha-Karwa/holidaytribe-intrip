import { and, desc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { bookings, feedback, nudges, supplierItems, tickets, tripMembers, trips, type Db } from '@ht/db';
import {
  aggregate,
  bayesianScore,
  feedbackAsks,
  getTripPhase,
  isPeakMoment,
  keywordTagging,
  needsRecovery,
  NEW_ITEM_THRESHOLD,
  nextFeedbackAsk,
  priorFor,
  qualityFlag,
  round2,
  topTags,
  type FeedbackStage,
  type ScoredReview,
} from '@ht/shared';
import { adapterModes, adapters } from '../adapters';
import { HttpError, notFound } from '../http';
import { track } from './analytics';
import { createTicket } from './tickets';
import { tripNow } from './trips';

type Trip = typeof trips.$inferSelect;
type Feedback = typeof feedback.$inferSelect;

// ───────────────────────── AI tagging ─────────────────────────
const tagSchema = z.object({
  ai_tags: z.array(z.string()).max(6),
  sentiment: z.enum(['pos', 'neu', 'neg']),
  summary: z.string().max(200),
});

/**
 * Fast model in JSON mode (any language → English tags); keyword tagging when mocked or on error.
 * Only the comment and rating are sent — never names, phones or booking ids.
 */
export async function tagComment(comment: string, rating: number) {
  if (adapterModes().llm === 'gemini') {
    try {
      const r = await adapters().llm.classify(
        [
          'Tag this holiday review for a travel company. Reply in JSON.',
          'ai_tags: up to 6 short English tags (e.g. "Late pickup", "Helpful staff", "Jain options").',
          'sentiment: pos | neu | neg. summary: one English sentence.',
          `Rating: ${rating}/5`,
          `Review: """${comment.slice(0, 1000)}"""`,
        ].join('\n'),
        tagSchema,
      );
      return { aiTags: r.ai_tags, sentiment: r.sentiment, summary: r.summary };
    } catch (err) {
      console.warn('[feedback] AI tagging failed, using keywords', (err as Error).message);
    }
  }
  return keywordTagging(comment, rating);
}

// ───────────────────────── submit ─────────────────────────
export interface SubmitFeedbackInput {
  trip: Trip;
  profileId: string;
  bookingId: string | null;
  stage: FeedbackStage;
  rating: number;
  tags: string[];
  comment?: string | null;
  notReally?: boolean;
  clientMessageId?: string | null;
}

/** Quick "All good with your room?" answers don't move a hotel's score (binary, not a rating). */
const isQuickRoom = (stage: string, bookingType: string | null | undefined) =>
  stage === 'quick' && bookingType === 'hotel';

export async function submitFeedback(db: Db, input: SubmitFeedbackInput) {
  if (input.clientMessageId) {
    const [dup] = await db
      .select()
      .from(feedback)
      .where(eq(feedback.clientMessageId, input.clientMessageId))
      .limit(1);
    if (dup) return { feedback: dup, recovery: false, peak: false, duplicate: true };
  }
  let booking: typeof bookings.$inferSelect | undefined;
  if (input.bookingId) {
    [booking] = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, input.bookingId), eq(bookings.tripId, input.trip.id)))
      .limit(1);
    if (!booking) throw notFound('Booking not found on this trip.');
  }
  const [member] = await db
    .select({ id: tripMembers.id })
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, input.trip.id), eq(tripMembers.profileId, input.profileId)))
    .limit(1);

  const comment = input.comment?.trim() || null;
  const tagged = comment ? await tagComment(comment, input.rating) : null;
  const sentiment =
    tagged?.sentiment ?? (input.rating <= 2 || input.notReally ? 'neg' : input.rating >= 4 ? 'pos' : 'neu');
  const [row] = await db
    .insert(feedback)
    .values({
      tripId: input.trip.id,
      bookingId: booking?.id ?? null,
      supplierItemId: booking?.supplierItemId ?? null,
      memberId: member?.id ?? null,
      profileId: input.profileId,
      stage: input.stage,
      rating: input.rating,
      tags: input.notReally ? [...input.tags, 'Not really'] : input.tags,
      comment,
      sentiment,
      aiTags: tagged?.aiTags ?? [],
      aiSummary: tagged?.summary ?? null,
      clientMessageId: input.clientMessageId ?? null,
    })
    .returning();

  // The ask (if any) is done.
  const key = `${booking?.id ?? 'trip'}:${input.stage}`;
  await db
    .update(nudges)
    .set({ actedAt: new Date() })
    .where(
      and(
        eq(nudges.tripId, input.trip.id),
        eq(nudges.profileId, input.profileId),
        eq(nudges.kind, 'feedback'),
        isNull(nudges.actedAt),
        sql`${nudges.payload}->>'key' = ${key}`,
      ),
    );

  if (booking?.supplierItemId) await recomputeSupplier(db, booking.supplierItemId);
  const peak = isPeakMoment(booking?.type ?? null, input.rating);
  const recovery = needsRecovery(input.rating, input.notReally);
  await track(
    db,
    'feedback_submitted',
    { stage: input.stage, rating: input.rating, type: booking?.type ?? 'trip', peak, recovery },
    { profileId: input.profileId, tripId: input.trip.id },
  );
  return { feedback: row!, recovery, peak, duplicate: false };
}

/** "Yes, please help" after a low rating → SEV3 ticket linked to the feedback. Idempotent. */
export async function openFeedbackTicket(db: Db, feedbackId: string, profileId: string) {
  const [f] = await db.select().from(feedback).where(eq(feedback.id, feedbackId)).limit(1);
  if (!f || f.profileId !== profileId) throw notFound('Feedback not found.');
  if (f.ticketId) {
    const [t] = await db.select().from(tickets).where(eq(tickets.id, f.ticketId)).limit(1);
    if (t) return t;
  }
  if (!needsRecovery(f.rating, f.tags.includes('Not really')))
    throw new HttpError(409, 'not_needed', 'This feedback did not ask for a fix.');
  const [trip] = await db.select().from(trips).where(eq(trips.id, f.tripId)).limit(1);
  const [b] = f.bookingId
    ? await db.select({ title: bookings.title }).from(bookings).where(eq(bookings.id, f.bookingId)).limit(1)
    : [];
  const what = b?.title ?? 'the trip';
  const detail = [f.tags.length ? f.tags.join(', ') : null, f.comment].filter(Boolean).join(' — ');
  const { ticket } = await createTicket(db, {
    trip: trip!,
    profileId,
    severity: 'SEV3',
    topic: 'feedback',
    channel: 'feedback',
    text: `Feedback on ${what}: ${f.rating}/5${detail ? ` — ${detail}` : ''}. Traveller asked us to fix it now.`,
    bookingId: f.bookingId,
    needsHuman: true,
    firstSender: 'system',
    aiSummary: f.aiSummary ?? `Low rating (${f.rating}/5) on ${what}.`,
  });
  await db.update(feedback).set({ ticketId: ticket.id }).where(eq(feedback.id, f.id));
  return ticket;
}

// ───────────────────────── scoring ─────────────────────────
/** Recompute bayes_score, top_tags, is_new and the quality flag for one supplier item (§12). */
export async function recomputeSupplier(db: Db, itemId: string, now = new Date()) {
  const [item] = await db.select().from(supplierItems).where(eq(supplierItems.id, itemId)).limit(1);
  if (!item) return null;
  // Verified = linked to a real booking on a trip the reviewer travelled on.
  const rows = await db
    .select({
      rating: feedback.rating,
      createdAt: feedback.createdAt,
      tags: feedback.tags,
      aiTags: feedback.aiTags,
      stage: feedback.stage,
      bookingType: bookings.type,
      memberId: feedback.memberId,
    })
    .from(feedback)
    .innerJoin(bookings, eq(bookings.id, feedback.bookingId))
    .where(and(eq(feedback.supplierItemId, itemId), isNotNull(feedback.bookingId)));
  const reviews: ScoredReview[] = rows
    .filter((r) => !isQuickRoom(r.stage, r.bookingType))
    .map((r) => ({ rating: r.rating, createdAt: r.createdAt, verified: r.memberId != null }));
  const agg = aggregate(reviews, now, { n: item.importedReviewCount, ratingSum: item.importedRatingSum });
  const peers = await db
    .select({ n: supplierItems.reviewCount, sum: supplierItems.ratingSum })
    .from(supplierItems)
    .where(
      and(
        ne(supplierItems.id, item.id),
        eq(supplierItems.type, item.type),
        eq(supplierItems.destinationCity, item.destinationCity),
        eq(supplierItems.priceBand, item.priceBand),
      ),
    );
  // Only established peers (n ≥ 5) define "normal" for the segment; tiny samples would skew it.
  const prior = priorFor(
    peers.filter((p) => p.n >= NEW_ITEM_THRESHOLD).map((p) => p.sum / p.n),
    item.expertInspectionScore,
  );
  const score = round2(bayesianScore(prior, agg.weightedSum, agg.weightedN));
  const tags = topTags(
    item.importedTags,
    rows.map((r) => [...new Set([...r.tags.filter((t) => t !== 'Not really'), ...r.aiTags])]),
  );
  const flag = qualityFlag({ reviews, score, n: agg.n, now });
  const [updated] = await db
    .update(supplierItems)
    .set({
      reviewCount: agg.n,
      ratingSum: agg.ratingSum,
      weightedN: agg.weightedN,
      weightedSum: agg.weightedSum,
      bayesScore: score,
      topTags: tags,
      isNew: agg.n < 5,
      qualityFlag: flag,
    })
    .where(eq(supplierItems.id, item.id))
    .returning();
  return updated!;
}

export async function recomputeAll(db: Db, now = new Date()) {
  const items = await db.select({ id: supplierItems.id }).from(supplierItems);
  for (const i of items) await recomputeSupplier(db, i.id, now);
  return { items: items.length };
}

// ───────────────────────── scheduler ─────────────────────────
const askKey = (f: Pick<Feedback, 'bookingId' | 'stage'>) => `${f.bookingId ?? 'trip'}:${f.stage}`;

/** One ask per traveller per day (§12). Creates a `feedback` nudge + push. */
export async function runFeedbackSchedulerForTrip(db: Db, trip: Trip) {
  const now = await tripNow(db, trip.id);
  const phase = getTripPhase(trip, now);
  if (phase === 'pre_trip') return [];
  const [rows, members, given, asked, openTickets] = await Promise.all([
    db.select().from(bookings).where(eq(bookings.tripId, trip.id)),
    db
      .select({ profileId: tripMembers.profileId })
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, trip.id), isNotNull(tripMembers.profileId))),
    db.select().from(feedback).where(eq(feedback.tripId, trip.id)),
    db
      .select()
      .from(nudges)
      .where(and(eq(nudges.tripId, trip.id), eq(nudges.kind, 'feedback'))),
    db
      .select({ id: tickets.id, openedBy: tickets.openedBy })
      .from(tickets)
      .where(and(eq(tickets.tripId, trip.id), ne(tickets.status, 'resolved'))),
  ]);
  const asks = feedbackAsks(trip, rows);
  const created: (typeof nudges.$inferSelect)[] = [];
  for (const m of members) {
    const pid = m.profileId!;
    const mine = asked.filter((n) => n.profileId === pid);
    const ask = nextFeedbackAsk(asks, {
      now,
      answered: new Set(given.filter((f) => f.profileId === pid).map(askKey)),
      asked: new Set(mine.map((n) => String(n.payload.key))),
      lastAskAt: mine.reduce<Date | null>((a, n) => (!a || n.createdAt > a ? n.createdAt : a), null),
      // Any open ticket on the trip: ask after it's resolved.
      hasOpenTicket: openTickets.length > 0,
    });
    if (!ask) continue;
    const [n] = await db
      .insert(nudges)
      .values({
        tripId: trip.id,
        profileId: pid,
        kind: 'feedback',
        phase,
        payload: {
          key: ask.key,
          bookingId: ask.bookingId,
          stage: ask.stage,
          title: ask.title,
          quickRoom: !!ask.quickRoom,
        },
        // `createdAt` is the real ask time; the trip clock decides what is due.
        createdAt: now,
      })
      .returning();
    created.push(n!);
    const body = ask.quickRoom ? 'All good with your room?' : `How was ${ask.title}? Three taps.`;
    await adapters().push.send(pid, 'Holiday Tribe', body, {
      tripId: trip.id,
      kind: 'feedback',
      route: `/feedback/${ask.bookingId ?? 'trip'}`,
    });
    await track(db, 'feedback_asked', { stage: ask.stage }, { profileId: pid, tripId: trip.id });
  }
  return created;
}

export async function runFeedbackScheduler(db: Db) {
  const live = await db
    .select()
    .from(trips)
    .where(
      and(
        inArray(trips.status, ['booked', 'in_progress', 'completed']),
        sql`${trips.code} not like 'HT-DEMO-%'`, // KPI demo data never gets asks
      ),
    );
  let asked = 0;
  for (const t of live) asked += (await runFeedbackSchedulerForTrip(db, t)).length;
  return { trips: live.length, asked };
}

/** Open asks for this traveller (newest first), minus anything already answered. */
export async function feedbackPrompts(db: Db, tripId: string, profileId: string) {
  const [open, given] = await Promise.all([
    db
      .select()
      .from(nudges)
      .where(
        and(
          eq(nudges.tripId, tripId),
          eq(nudges.profileId, profileId),
          eq(nudges.kind, 'feedback'),
          isNull(nudges.actedAt),
          isNull(nudges.dismissedAt),
        ),
      )
      .orderBy(desc(nudges.createdAt)),
    db
      .select({ bookingId: feedback.bookingId, stage: feedback.stage })
      .from(feedback)
      .where(and(eq(feedback.tripId, tripId), eq(feedback.profileId, profileId))),
  ]);
  const done = new Set(given.map(askKey));
  return open
    .filter((n) => !done.has(String(n.payload.key)))
    .map((n) => ({ id: n.id, kind: n.kind, payload: n.payload }));
}

/** Feedback on a trip for the ops trip page / reviews. */
export async function listFeedback(
  db: Db,
  opts: { tripId?: string; supplierItemId?: string; limit?: number },
) {
  return db
    .select({
      id: feedback.id,
      tripId: feedback.tripId,
      tripCode: trips.code,
      bookingId: feedback.bookingId,
      bookingTitle: bookings.title,
      supplierItemId: feedback.supplierItemId,
      stage: feedback.stage,
      rating: feedback.rating,
      tags: feedback.tags,
      comment: feedback.comment,
      sentiment: feedback.sentiment,
      aiTags: feedback.aiTags,
      aiSummary: feedback.aiSummary,
      ticketId: feedback.ticketId,
      createdAt: feedback.createdAt,
      hasKids: trips.hasKids,
      hasElders: trips.hasElders,
      occasion: trips.occasion,
    })
    .from(feedback)
    .innerJoin(trips, eq(trips.id, feedback.tripId))
    .leftJoin(bookings, eq(bookings.id, feedback.bookingId))
    .where(
      and(
        opts.tripId || opts.supplierItemId ? undefined : sql`${trips.code} not like 'HT-DEMO-%'`, // KPI demo data
        opts.tripId ? eq(feedback.tripId, opts.tripId) : undefined,
        opts.supplierItemId ? eq(feedback.supplierItemId, opts.supplierItemId) : undefined,
      ),
    )
    .orderBy(desc(feedback.createdAt))
    .limit(opts.limit ?? 100);
}
