import { describe, expect, it } from 'vitest';
import {
  byDestination,
  isWorryFree,
  llmCostInr,
  median,
  monthlySeries,
  summarize,
  type TripFacts,
} from '../src/kpis';

const trip = (o: Partial<TripFacts> = {}): TripFacts => ({
  id: 't',
  destination: 'Indonesia',
  endDate: '2026-10-10',
  completed: true,
  tripRating: 5,
  tickets: [],
  attachPaise: 0,
  repeat: false,
  referred: false,
  activated: true,
  packBeforeDeparture: true,
  feedbackAsked: 0,
  feedbackAnswered: 0,
  guardianEvents: 0,
  guardianSaves: 0,
  suggestionsShown: 0,
  suggestionsDismissed: 0,
  reviewRatings: [],
  llmTokensIn: 0,
  llmTokensOut: 0,
  ...o,
});
const tk = (severity: string, slaBreached = false, firstReplySeconds: number | null = 30) => ({
  severity,
  slaBreached,
  firstReplySeconds,
  humanContact: firstReplySeconds != null,
});
const PRICE = { inrPer1kIn: 0.01, inrPer1kOut: 0.04 };

describe('North Star: worry-free trips', () => {
  it('needs completion and a trip rating ≥ 4', () => {
    expect(isWorryFree(trip())).toBe(true);
    expect(isWorryFree(trip({ tripRating: 4 }))).toBe(true);
    expect(isWorryFree(trip({ tripRating: 3.9 }))).toBe(false);
    expect(isWorryFree(trip({ tripRating: null }))).toBe(false);
    expect(isWorryFree(trip({ completed: false }))).toBe(false);
  });
  it('a breached SEV1/SEV2 spoils it; SEV3 breaches and on-time SEV1s do not', () => {
    expect(isWorryFree(trip({ tickets: [tk('SEV1', true)] }))).toBe(false);
    expect(isWorryFree(trip({ tickets: [tk('SEV2', true)] }))).toBe(false);
    expect(isWorryFree(trip({ tickets: [tk('SEV3', true)] }))).toBe(true);
    expect(isWorryFree(trip({ tickets: [tk('SEV1', false)] }))).toBe(true);
  });
  it('is worry-free ÷ completed trips (in-progress trips excluded)', () => {
    const s = summarize(
      [trip(), trip({ tripRating: 2 }), trip({ tickets: [tk('SEV1', true)] }), trip({ completed: false })],
      PRICE,
    );
    expect(s.completedTrips).toBe(3);
    expect(s.worryFreeTrips).toBe(1);
    expect(s.northStar).toBeCloseTo(1 / 3);
  });
});

describe('KPIs', () => {
  it('median', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
  it('SEV1 reply median, breaches, human contacts, attach, shares', () => {
    const s = summarize(
      [
        trip({
          tickets: [tk('SEV1', false, 40), tk('SEV3', false, null)],
          attachPaise: 300_000,
          repeat: true,
        }),
        trip({
          tickets: [tk('SEV1', true, 90), tk('SEV2', false, 200)],
          attachPaise: 100_000,
          referred: true,
        }),
      ],
      PRICE,
    );
    expect(s.sev1MedianFirstReplySeconds).toBe(65);
    expect(s.sev1Breaches).toBe(1);
    expect(s.sev1Count).toBe(2);
    expect(s.humanContactsPerTrip).toBe(1.5);
    expect(s.attachRevenuePerTripPaise).toBe(200_000);
    expect(s.repeatShare).toBe(0.5);
    expect(s.referralShare).toBe(0.5);
  });
  it('health metrics and the dismiss guardrail', () => {
    const s = summarize(
      [
        trip({
          feedbackAsked: 4,
          feedbackAnswered: 3,
          guardianEvents: 2,
          guardianSaves: 1,
          suggestionsShown: 10,
          suggestionsDismissed: 7,
          reviewRatings: [5, 3, 4, 2],
        }),
        trip({ activated: false, packBeforeDeparture: false, llmTokensIn: 100_000, llmTokensOut: 10_000 }),
      ],
      PRICE,
    );
    expect(s.health.activation).toBe(0.5);
    expect(s.health.packBeforeDeparture).toBe(0.5);
    expect(s.health.feedbackResponse).toBe(0.75);
    expect(s.health.guardianSaves).toBe(0.5);
    expect(s.health.suggestionDismiss).toBe(0.7);
    expect(s.health.suggestionDismissOverGuardrail).toBe(true);
    expect(s.health.reviewsUnder4).toBe(0.5);
    expect(s.health.llmCostPerTripInr).toBeCloseTo((1 + 0.4) / 2);
  });
  it('empty input gives nulls, not NaN', () => {
    const s = summarize([], PRICE);
    expect(s.northStar).toBeNull();
    expect(s.health.suggestionDismiss).toBeNull();
    expect(s.health.suggestionDismissOverGuardrail).toBe(false);
  });
  it('LLM cost', () => expect(llmCostInr(2000, 1000, PRICE)).toBeCloseTo(0.06));
  it('monthly and destination series', () => {
    const ts = [
      trip({ endDate: '2026-09-02', tickets: [tk('SEV1', false, 50)] }),
      trip({ endDate: '2026-10-02', destination: 'UAE', tripRating: 3 }),
      trip({ endDate: '2026-10-20', destination: 'UAE' }),
    ];
    const m = monthlySeries(ts);
    expect(m.map((x) => x.month)).toEqual(['2026-09', '2026-10']);
    expect(m[0]).toMatchObject({ SEV1: 1, sev1MedianReply: 50, worryFree: 1 });
    expect(m[1]!.worryFree).toBe(0.5);
    expect(byDestination(ts)[0]).toMatchObject({ destination: 'UAE', trips: 2, worryFree: 0.5 });
  });
});
