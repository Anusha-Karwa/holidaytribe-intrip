import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import {
  analyticsEvents,
  edits,
  feedback,
  guardianEvents,
  nudges,
  profiles,
  referrals,
  tickets,
  trips,
  type Db,
} from '@ht/db';
import { byDestination, monthlySeries, summarize, type TripFacts } from '@ht/shared';
import { env } from '../env';

export const DEMO_TRIP_PREFIX = 'HT-DEMO-';

export interface KpiFilter {
  from?: string;
  to?: string;
  destination?: string;
}

const group = <T, K>(rows: T[], key: (r: T) => K) => {
  const m = new Map<K, T[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return m;
};

/** One fact row per trip (by trip end date), then the pure KPI maths from `@ht/shared/kpis`. */
export async function tripFacts(db: Db, f: KpiFilter): Promise<{ facts: TripFacts[]; demoTrips: number }> {
  const rows = await db
    .select()
    .from(trips)
    .where(
      and(
        f.from ? gte(trips.endDate, f.from) : undefined,
        f.to ? lte(trips.endDate, f.to) : undefined,
        f.destination ? eq(trips.destinationCountry, f.destination) : undefined,
        sql`${trips.status} <> 'cancelled'`,
      ),
    );
  if (!rows.length) return { facts: [], demoTrips: 0 };
  const ids = rows.map((t) => t.id);
  const leadIds = [...new Set(rows.map((t) => t.leadTravellerId).filter((x): x is string => !!x))];
  const [tix, fb, nd, ed, gd, ev, leads, allLeadTrips] = await Promise.all([
    db.select().from(tickets).where(inArray(tickets.tripId, ids)),
    db
      .select({ tripId: feedback.tripId, stage: feedback.stage, rating: feedback.rating })
      .from(feedback)
      .where(inArray(feedback.tripId, ids)),
    db
      .select({
        tripId: nudges.tripId,
        kind: nudges.kind,
        dismissedAt: nudges.dismissedAt,
        actedAt: nudges.actedAt,
      })
      .from(nudges)
      .where(inArray(nudges.tripId, ids)),
    db
      .select({ tripId: edits.tripId, diff: edits.diffPaise })
      .from(edits)
      .where(and(inArray(edits.tripId, ids), eq(edits.status, 'confirmed'), eq(edits.mode, 'self_serve'))),
    db
      .select({ tripId: guardianEvents.tripId, status: guardianEvents.actionStatus })
      .from(guardianEvents)
      .where(inArray(guardianEvents.tripId, ids)),
    db
      .select({
        tripId: analyticsEvents.tripId,
        name: analyticsEvents.name,
        props: analyticsEvents.props,
        createdAt: analyticsEvents.createdAt,
      })
      .from(analyticsEvents)
      .where(
        and(
          inArray(analyticsEvents.tripId, ids),
          inArray(analyticsEvents.name, [
            'app_opened',
            'trip_home_viewed',
            'offline_pack_downloaded',
            'llm_tokens',
          ]),
        ),
      ),
    leadIds.length
      ? db
          .select({ id: profiles.id, phone: profiles.phone })
          .from(profiles)
          .where(inArray(profiles.id, leadIds))
      : Promise.resolve([]),
    leadIds.length
      ? db
          .select({ id: trips.id, lead: trips.leadTravellerId, startDate: trips.startDate })
          .from(trips)
          .where(inArray(trips.leadTravellerId, leadIds))
      : Promise.resolve([]),
  ]);
  const phones = leads.map((l) => l.phone).filter((p): p is string => !!p);
  const referred = new Set(
    phones.length
      ? (
          await db
            .select({ phone: referrals.inviteePhone })
            .from(referrals)
            .where(
              and(inArray(referrals.inviteePhone, phones), inArray(referrals.status, ['booked', 'rewarded'])),
            )
        ).map((r) => r.phone)
      : [],
  );
  const phoneOf = new Map(leads.map((l) => [l.id, l.phone]));
  const T = group(tix, (x) => x.tripId);
  const F = group(fb, (x) => x.tripId);
  const N = group(nd, (x) => x.tripId);
  const E = group(ed, (x) => x.tripId);
  const G = group(gd, (x) => x.tripId);
  const V = group(ev, (x) => x.tripId);
  const today = new Date().toISOString().slice(0, 10);

  const facts = rows.map((t): TripFacts => {
    const tripFb = F.get(t.id) ?? [];
    const tripRatings = tripFb.filter((x) => x.stage === 'trip').map((x) => x.rating);
    const tn = N.get(t.id) ?? [];
    const ask = tn.filter((x) => x.kind === 'feedback');
    const sug = tn.filter((x) => x.kind === 'addon');
    const tev = V.get(t.id) ?? [];
    const departure = new Date(`${t.startDate}T00:00:00Z`).getTime();
    const tokens = tev.filter((x) => x.name === 'llm_tokens');
    return {
      id: t.id,
      destination: t.destinationCountry,
      endDate: t.endDate,
      completed: t.status === 'completed' || t.endDate < today,
      tripRating: tripRatings.length ? tripRatings.reduce((a, b) => a + b, 0) / tripRatings.length : null,
      tickets: (T.get(t.id) ?? []).map((k) => ({
        severity: k.severity,
        slaBreached: k.slaBreached,
        firstReplySeconds: k.firstHumanReplyAt
          ? Math.max(0, Math.round((k.firstHumanReplyAt.getTime() - k.createdAt.getTime()) / 1000))
          : null,
        humanContact: !!k.firstHumanReplyAt,
      })),
      attachPaise: (E.get(t.id) ?? []).reduce((a, x) => a + Math.max(0, x.diff ?? 0), 0),
      repeat: allLeadTrips.some(
        (o) => o.lead === t.leadTravellerId && o.id !== t.id && o.startDate < t.startDate,
      ),
      referred: !!t.leadTravellerId && referred.has(phoneOf.get(t.leadTravellerId) ?? ''),
      activated: tev.some((x) => x.name === 'app_opened' || x.name === 'trip_home_viewed'),
      packBeforeDeparture: tev.some(
        (x) => x.name === 'offline_pack_downloaded' && x.createdAt.getTime() < departure,
      ),
      feedbackAsked: ask.length,
      feedbackAnswered: ask.filter((x) => x.actedAt).length,
      guardianEvents: (G.get(t.id) ?? []).length,
      guardianSaves: (G.get(t.id) ?? []).filter((x) => x.status === 'auto_done').length,
      suggestionsShown: sug.length,
      suggestionsDismissed: sug.filter((x) => x.dismissedAt).length,
      reviewRatings: tripFb.filter((x) => x.stage !== 'trip').map((x) => x.rating),
      llmTokensIn: tokens.reduce((a, x) => a + (Number(x.props.input) || 0), 0),
      llmTokensOut: tokens.reduce((a, x) => a + (Number(x.props.output) || 0), 0),
    };
  });
  return { facts, demoTrips: rows.filter((t) => t.code.startsWith(DEMO_TRIP_PREFIX)).length };
}

export async function kpiDashboard(db: Db, f: KpiFilter) {
  const { facts, demoTrips } = await tripFacts(db, f);
  const price = {
    inrPer1kIn: env().LLM_COST_INR_PER_1K_INPUT,
    inrPer1kOut: env().LLM_COST_INR_PER_1K_OUTPUT,
  };
  const destinations = (await db.selectDistinct({ d: trips.destinationCountry }).from(trips))
    .map((x) => x.d)
    .sort();
  return {
    filter: f,
    demoData: demoTrips > 0,
    demoTrips,
    summary: summarize(facts, price),
    monthly: monthlySeries(facts),
    byDestination: byDestination(facts),
    destinations,
    llmPrice: price,
  };
}
