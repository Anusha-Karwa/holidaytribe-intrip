/**
 * North Star + KPIs — BUILD_SPEC §17. Pure: the server gathers one `TripFacts` per trip.
 */

export interface TicketFact {
  severity: string;
  slaBreached: boolean;
  /** Seconds from ticket creation to the first human reply (null = no human reply). */
  firstReplySeconds: number | null;
  humanContact: boolean;
}

export interface TripFacts {
  id: string;
  destination: string;
  /** Trip-local end date (YYYY-MM-DD). */
  endDate: string;
  completed: boolean;
  /** Average whole-trip rating (null = not rated). */
  tripRating: number | null;
  tickets: TicketFact[];
  /** Confirmed self-serve edits + add-ons, in paise. */
  attachPaise: number;
  repeat: boolean;
  referred: boolean;
  activated: boolean;
  packBeforeDeparture: boolean;
  feedbackAsked: number;
  feedbackAnswered: number;
  guardianEvents: number;
  guardianSaves: number;
  suggestionsShown: number;
  suggestionsDismissed: number;
  reviewRatings: number[];
  llmTokensIn: number;
  llmTokensOut: number;
}

export interface LlmPrice {
  /** ₹ per 1,000 input tokens. */
  inrPer1kIn: number;
  /** ₹ per 1,000 output tokens. */
  inrPer1kOut: number;
}

export const DISMISS_GUARDRAIL = 0.7;

export const ratio = (n: number, d: number): number | null => (d > 0 ? n / d : null);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Worry-free: rated ≥ 4 and no SEV1/SEV2 ticket that breached its SLA. */
export function isWorryFree(t: TripFacts): boolean {
  if (!t.completed || t.tripRating == null || t.tripRating < 4) return false;
  return !t.tickets.some((k) => (k.severity === 'SEV1' || k.severity === 'SEV2') && k.slaBreached);
}

export function llmCostInr(tokensIn: number, tokensOut: number, p: LlmPrice): number {
  return (tokensIn / 1000) * p.inrPer1kIn + (tokensOut / 1000) * p.inrPer1kOut;
}

export interface KpiSummary {
  trips: number;
  completedTrips: number;
  northStar: number | null;
  worryFreeTrips: number;
  humanContactsPerTrip: number | null;
  sev1MedianFirstReplySeconds: number | null;
  sev1Breaches: number;
  sev1Count: number;
  attachRevenuePerTripPaise: number | null;
  repeatShare: number | null;
  referralShare: number | null;
  health: {
    activation: number | null;
    packBeforeDeparture: number | null;
    feedbackResponse: number | null;
    guardianSaves: number | null;
    suggestionDismiss: number | null;
    suggestionDismissOverGuardrail: boolean;
    reviewsUnder4: number | null;
    llmCostPerTripInr: number | null;
  };
}

export function summarize(trips: TripFacts[], price: LlmPrice): KpiSummary {
  const completed = trips.filter((t) => t.completed);
  const worryFree = completed.filter(isWorryFree).length;
  const sev1 = trips.flatMap((t) => t.tickets.filter((k) => k.severity === 'SEV1'));
  const shown = sum(trips.map((t) => t.suggestionsShown));
  const dismissed = sum(trips.map((t) => t.suggestionsDismissed));
  const reviews = trips.flatMap((t) => t.reviewRatings);
  const dismissRate = ratio(dismissed, shown);
  return {
    trips: trips.length,
    completedTrips: completed.length,
    northStar: ratio(worryFree, completed.length),
    worryFreeTrips: worryFree,
    humanContactsPerTrip: ratio(
      sum(trips.map((t) => t.tickets.filter((k) => k.humanContact).length)),
      trips.length,
    ),
    sev1MedianFirstReplySeconds: median(
      sev1.flatMap((k) => (k.firstReplySeconds == null ? [] : [k.firstReplySeconds])),
    ),
    sev1Breaches: sev1.filter((k) => k.slaBreached).length,
    sev1Count: sev1.length,
    attachRevenuePerTripPaise: ratio(sum(trips.map((t) => t.attachPaise)), trips.length),
    repeatShare: ratio(trips.filter((t) => t.repeat).length, trips.length),
    referralShare: ratio(trips.filter((t) => t.referred).length, trips.length),
    health: {
      activation: ratio(trips.filter((t) => t.activated).length, trips.length),
      packBeforeDeparture: ratio(trips.filter((t) => t.packBeforeDeparture).length, trips.length),
      feedbackResponse: ratio(
        sum(trips.map((t) => t.feedbackAnswered)),
        sum(trips.map((t) => t.feedbackAsked)),
      ),
      guardianSaves: ratio(sum(trips.map((t) => t.guardianSaves)), sum(trips.map((t) => t.guardianEvents))),
      suggestionDismiss: dismissRate,
      suggestionDismissOverGuardrail: dismissRate != null && dismissRate >= DISMISS_GUARDRAIL,
      reviewsUnder4: ratio(reviews.filter((r) => r < 4).length, reviews.length),
      llmCostPerTripInr: ratio(
        sum(trips.map((t) => llmCostInr(t.llmTokensIn, t.llmTokensOut, price))),
        trips.length,
      ),
    },
  };
}

/** Month buckets (by trip end date) for the trend charts. */
export function monthlySeries(trips: TripFacts[]) {
  const by = new Map<string, TripFacts[]>();
  for (const t of trips) {
    const m = t.endDate.slice(0, 7);
    by.set(m, [...(by.get(m) ?? []), t]);
  }
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, ts]) => {
      const completed = ts.filter((t) => t.completed);
      const tickets = ts.flatMap((t) => t.tickets);
      const sev1 = tickets.filter((k) => k.severity === 'SEV1' && k.firstReplySeconds != null);
      return {
        month,
        trips: ts.length,
        worryFree: ratio(completed.filter(isWorryFree).length, completed.length),
        SEV1: tickets.filter((k) => k.severity === 'SEV1').length,
        SEV2: tickets.filter((k) => k.severity === 'SEV2').length,
        SEV3: tickets.filter((k) => k.severity === 'SEV3').length,
        sev1MedianReply: median(sev1.map((k) => k.firstReplySeconds!)),
        attachPerTripPaise: ratio(sum(ts.map((t) => t.attachPaise)), ts.length),
      };
    });
}

export function byDestination(trips: TripFacts[]) {
  const by = new Map<string, TripFacts[]>();
  for (const t of trips) by.set(t.destination, [...(by.get(t.destination) ?? []), t]);
  return [...by.entries()]
    .map(([destination, ts]) => {
      const completed = ts.filter((t) => t.completed);
      return {
        destination,
        trips: ts.length,
        worryFree: ratio(completed.filter(isWorryFree).length, completed.length),
        attachPerTripPaise: ratio(sum(ts.map((t) => t.attachPaise)), ts.length),
      };
    })
    .sort((a, b) => b.trips - a.trips);
}
