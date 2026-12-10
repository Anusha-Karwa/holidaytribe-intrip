import { describe, expect, it } from 'vitest';
import {
  addonEligible,
  feedbackAsks,
  needsRecovery,
  isPeakMoment,
  nextFeedbackAsk,
  nextTripIdeas,
  pickAddon,
  pushAllowedNow,
  referralEligible,
  referralMoment,
  scarcityLabel,
  scoreAddon,
  type AddonContext,
  type AddonLite,
  type ReferralInput,
} from '../src/nudgeRules';
import { zonedToUtc } from '../src/time';

const TZ = 'Asia/Makassar';
const at = (s: string) => zonedToUtc(s, TZ);
const HOUR = 3600_000;

describe('referral eligibility', () => {
  const now = at('2026-12-26T12:00:00');
  const base: ReferralInput = {
    moment: 'trip_peak',
    phase: 'in_trip',
    now,
    shownThisPhase: 0,
    tickets: [],
    minRatingThisTrip: 5,
  };
  it('allows a happy moment', () => expect(referralEligible(base).ok).toBe(true));
  it('needs a moment', () =>
    expect(referralEligible({ ...base, moment: null })).toEqual({ ok: false, reason: 'no_moment' }));
  it('max one per phase', () =>
    expect(referralEligible({ ...base, shownThisPhase: 1 })).toEqual({
      ok: false,
      reason: 'already_shown_this_phase',
    }));
  it('never within 24 h of a SEV1/SEV2 ticket', () => {
    for (const severity of ['SEV1', 'SEV2'] as const) {
      const t = { severity, status: 'resolved', createdAt: new Date(now.getTime() - 23 * HOUR) };
      expect(referralEligible({ ...base, tickets: [t] })).toEqual({
        ok: false,
        reason: 'recent_urgent_ticket',
      });
      const old = { ...t, createdAt: new Date(now.getTime() - 25 * HOUR) };
      expect(referralEligible({ ...base, tickets: [old] }).ok).toBe(true);
    }
  });
  it('a resolved SEV3 does not block', () => {
    const t = { severity: 'SEV3' as const, status: 'resolved', createdAt: new Date(now.getTime() - HOUR) };
    expect(referralEligible({ ...base, tickets: [t] }).ok).toBe(true);
  });
  it('never during an open ticket', () => {
    const t = { severity: 'SEV3' as const, status: 'open', createdAt: new Date(now.getTime() - 48 * HOUR) };
    expect(referralEligible({ ...base, tickets: [t] })).toEqual({ ok: false, reason: 'open_ticket' });
  });
  it('never after a rating ≤ 2 on this trip', () => {
    expect(referralEligible({ ...base, minRatingThisTrip: 2 })).toEqual({ ok: false, reason: 'low_rating' });
    expect(referralEligible({ ...base, minRatingThisTrip: 3 }).ok).toBe(true);
  });
  it('moments', () => {
    expect(referralMoment({ phase: 'pre_trip', visaStatus: 'approved', hadPeakActivity: false })).toBe(
      'visa_approved',
    );
    expect(referralMoment({ phase: 'pre_trip', visaStatus: 'submitted', hadPeakActivity: false })).toBeNull();
    expect(referralMoment({ phase: 'in_trip', visaStatus: 'approved', hadPeakActivity: false })).toBeNull();
    expect(referralMoment({ phase: 'in_trip', visaStatus: 'approved', hadPeakActivity: true })).toBe(
      'trip_peak',
    );
    expect(referralMoment({ phase: 'post_trip', visaStatus: 'approved', hadPeakActivity: false })).toBe(
      'post_trip',
    );
  });
  it('peak moment = 5★ activity; recovery at ≤ 2 or "not really"', () => {
    expect(isPeakMoment('activity', 5)).toBe(true);
    expect(isPeakMoment('hotel', 5)).toBe(false);
    expect(needsRecovery(2)).toBe(true);
    expect(needsRecovery(3)).toBe(false);
    expect(needsRecovery(4, true)).toBe(true);
  });
});

const addon = (o: Partial<AddonLite>): AddonLite => ({
  id: 'a',
  title: 'A',
  category: 'spa',
  destinationCity: 'Ubud',
  pricePaisePerPerson: 350_000,
  durationMinutes: 90,
  tags: [],
  slotsLeft: null,
  ...o,
});
const ctx = (o: Partial<AddonContext> = {}): AddonContext => ({
  phase: 'in_trip',
  now: at('2026-12-26T12:00:00'),
  timezone: TZ,
  hasOpenTicket: false,
  shownToday: 0,
  longestFreeWindowMinutes: 0,
  hasKids: false,
  hasElders: false,
  occasion: null,
  rainProbability: 50,
  currentCity: null,
  dismissedCategories: [],
  budgetBand: 'mid',
  bookedAddonIds: [],
  ...o,
});

describe('add-on scoring', () => {
  it('+3 free window ≥ duration + 1 h', () => {
    expect(scoreAddon(addon({}), ctx({ longestFreeWindowMinutes: 150 })).score).toBe(3);
    expect(scoreAddon(addon({}), ctx({ longestFreeWindowMinutes: 149 })).score).toBe(0);
  });
  it('+2 tag fit (kids, elders, occasion) counted once', () => {
    const a = addon({ tags: ['kids_ok', 'elder_friendly'] });
    expect(scoreAddon(a, ctx({ hasKids: true, hasElders: true })).score).toBe(2);
    expect(scoreAddon(addon({ tags: ['romantic'] }), ctx({ occasion: 'anniversary' })).score).toBe(2);
    expect(scoreAddon(addon({ tags: ['romantic'] }), ctx()).score).toBe(0);
  });
  it('+2 weather fit', () => {
    expect(scoreAddon(addon({ tags: ['rain_ok'] }), ctx({ rainProbability: 70 })).score).toBe(2);
    expect(scoreAddon(addon({ tags: ['rain_ok'] }), ctx({ rainProbability: 69 })).score).toBe(0);
    expect(scoreAddon(addon({ tags: ['outdoor'] }), ctx({ rainProbability: 10 })).score).toBe(2);
    expect(scoreAddon(addon({ tags: ['outdoor'] }), ctx({ rainProbability: 80 })).score).toBe(0);
  });
  it('+1 same city, −5 dismissed type, −3 over ₹8,000 on mid budget', () => {
    expect(scoreAddon(addon({}), ctx({ currentCity: 'Ubud' })).score).toBe(1);
    expect(scoreAddon(addon({}), ctx({ dismissedCategories: ['spa'] })).score).toBe(-5);
    expect(scoreAddon(addon({ pricePaisePerPerson: 800_001 }), ctx()).score).toBe(-3);
    expect(scoreAddon(addon({ pricePaisePerPerson: 800_000 }), ctx()).score).toBe(0);
    expect(scoreAddon(addon({ pricePaisePerPerson: 900_000 }), ctx({ budgetBand: 'premium' })).score).toBe(0);
  });
  it('shows the best with score ≥ 4, else nothing', () => {
    const spa = addon({ id: 'spa', tags: ['rain_ok', 'elder_friendly'] });
    const atv = addon({ id: 'atv', category: 'adventure', tags: ['outdoor'] });
    const c = ctx({ rainProbability: 80, hasElders: true, currentCity: 'Ubud' });
    expect(pickAddon([atv, spa], c)?.addon.id).toBe('spa'); // 2+2+1 = 5
    expect(pickAddon([atv, spa], ctx({ rainProbability: 50 }))).toBeNull();
    expect(pickAddon([spa], { ...c, dismissedCategories: ['spa'] })).toBeNull();
  });
  it('max one a day, never with an open ticket, not 22:00–08:00, not post-trip', () => {
    const base = ctx();
    expect(addonEligible(base).ok).toBe(true);
    expect(addonEligible({ ...base, shownToday: 1 })).toEqual({ ok: false, reason: 'already_today' });
    expect(addonEligible({ ...base, hasOpenTicket: true })).toEqual({ ok: false, reason: 'open_ticket' });
    expect(addonEligible({ ...base, now: at('2026-12-26T22:00:00') })).toEqual({
      ok: false,
      reason: 'quiet_hours',
    });
    expect(addonEligible({ ...base, now: at('2026-12-26T07:59:00') }).ok).toBe(false);
    expect(addonEligible({ ...base, now: at('2026-12-26T08:00:00') }).ok).toBe(true);
    expect(addonEligible({ ...base, phase: 'post_trip' }).ok).toBe(false);
  });
  it('pre-trip only eSIM / insurance / room upgrade', () => {
    const esim = addon({ id: 'esim', category: 'esim', tags: ['rain_ok'] });
    const spa = addon({ id: 'spa', tags: ['rain_ok'] });
    const c = ctx({ phase: 'pre_trip', rainProbability: 80, longestFreeWindowMinutes: 600 });
    expect(pickAddon([spa, esim], c)?.addon.id).toBe('esim');
  });
  it('skips booked and sold-out add-ons; scarcity only when real', () => {
    const a = addon({ id: 'x', tags: ['rain_ok'] });
    const c = ctx({ rainProbability: 80, longestFreeWindowMinutes: 600 });
    expect(pickAddon([a], { ...c, bookedAddonIds: ['x'] })).toBeNull();
    expect(pickAddon([{ ...a, slotsLeft: 0 }], c)).toBeNull();
    expect(scarcityLabel(3)).toBe(3);
    expect(scarcityLabel(4)).toBeNull();
    expect(scarcityLabel(null)).toBeNull();
  });
});

describe('next trip ideas', () => {
  it('Bali villas + relaxed → Phuket, Maldives, Langkawi', () => {
    const r = nextTripIdeas({
      destination: 'Indonesia',
      topTags: ['Relaxed pace'],
      hasKids: false,
      occasion: null,
    });
    expect(r.ideas.map((i) => i.name)).toEqual(['Phuket', 'Maldives', 'Langkawi']);
  });
  it('Dubai + kids → Singapore, Abu Dhabi', () => {
    const r = nextTripIdeas({ destination: 'UAE', topTags: [], hasKids: true, occasion: null });
    expect(r.ideas.map((i) => i.name)).toEqual(['Singapore', 'Abu Dhabi']);
  });
  it('Thailand couple → Vietnam, Bali', () => {
    const r = nextTripIdeas({ destination: 'Thailand', topTags: [], hasKids: false, occasion: 'honeymoon' });
    expect(r.ideas.map((i) => i.name)).toEqual(['Vietnam', 'Bali']);
  });
  it('falls back to 2–3 ideas, never the same place', () => {
    const r = nextTripIdeas({ destination: 'Bali', topTags: [], hasKids: false, occasion: null });
    expect(r.ideas.length).toBeGreaterThanOrEqual(2);
    expect(r.ideas.map((i) => i.name)).not.toContain('Bali');
  });
});

describe('feedback asks', () => {
  const trip = { startDate: '2026-12-24', endDate: '2026-12-30', timezone: TZ, title: 'Bali' };
  const rows = [
    {
      id: 'tr',
      type: 'transfer',
      title: 'Airport → villa',
      startAt: at('2026-12-24T02:30:00'),
      endAt: at('2026-12-24T04:00:00'),
      status: 'confirmed',
    },
    {
      id: 'h',
      type: 'hotel',
      title: 'Villa',
      startAt: at('2026-12-24T14:00:00'),
      endAt: at('2026-12-27T12:00:00'),
      status: 'confirmed',
    },
    {
      id: 'act',
      type: 'activity',
      title: 'Kecak',
      startAt: at('2026-12-25T17:00:00'),
      endAt: at('2026-12-25T19:00:00'),
      status: 'confirmed',
    },
    {
      id: 'tr2',
      type: 'transfer',
      title: 'Ubud → Seminyak',
      startAt: at('2026-12-27T12:00:00'),
      endAt: null,
      status: 'confirmed',
    },
    {
      id: 'x',
      type: 'activity',
      title: 'Cancelled',
      startAt: at('2026-12-26T10:00:00'),
      endAt: null,
      status: 'cancelled',
    },
  ];
  const asks = feedbackAsks(trip, rows);
  const byKey = Object.fromEntries(asks.map((a) => [a.key, a]));
  it('maps the plan to asks (§12)', () => {
    expect(byKey['tr:quick']!.dueAt).toEqual(at('2026-12-24T14:30:00')); // 30 min after check-in
    expect(byKey['h:quick']!.dueAt).toEqual(at('2026-12-25T09:00:00')); // morning after night 1
    expect(byKey['h:quick']!.quickRoom).toBe(true);
    expect(byKey['h:full']!.dueAt).toEqual(at('2026-12-27T12:00:00')); // check-out
    expect(byKey['act:full']!.dueAt).toEqual(at('2026-12-25T20:00:00')); // 1 h after end
    expect(byKey['trip:trip']!.dueAt).toEqual(at('2026-12-31T10:00:00')); // day after return
    expect(byKey['tr2:quick']).toBeUndefined();
    expect(asks.some((a) => a.bookingId === 'x')).toBe(false);
  });
  const state = (o = {}) => ({
    now: at('2026-12-25T21:00:00'),
    answered: new Set<string>(),
    asked: new Set<string>(),
    lastAskAt: null as Date | null,
    hasOpenTicket: false,
    ...o,
  });
  it('picks the freshest due ask', () => expect(nextFeedbackAsk(asks, state())?.key).toBe('act:full'));
  it('max one ask per day', () =>
    expect(nextFeedbackAsk(asks, state({ lastAskAt: at('2026-12-25T09:00:00') }))).toBeNull());
  it('skips during an open ticket', () =>
    expect(nextFeedbackAsk(asks, state({ hasOpenTicket: true }))).toBeNull());
  it('skips answered or asked', () =>
    expect(
      nextFeedbackAsk(asks, state({ answered: new Set(['act:full']), asked: new Set(['h:quick']) }))?.key,
    ).toBe('tr:quick'));
  it('nothing before it is due', () =>
    expect(nextFeedbackAsk(asks, state({ now: at('2026-12-24T10:00:00') }))).toBeNull());
});

describe('push quiet hours', () => {
  const night = at('2026-12-26T23:00:00');
  const day = at('2026-12-26T07:00:00');
  it('holds routine pushes 22:00–07:00 trip-local', () => {
    expect(pushAllowedNow({ kind: 'feedback', now: night, timezone: TZ })).toBe(false);
    expect(pushAllowedNow({ kind: 'feedback', now: day, timezone: TZ })).toBe(true);
    expect(pushAllowedNow({ kind: 'guardian', severity: 'SEV3', now: night, timezone: TZ })).toBe(false);
  });
  it('lets Guardian SEV1/SEV2 and ticket replies through', () => {
    expect(pushAllowedNow({ kind: 'guardian', severity: 'SEV1', now: night, timezone: TZ })).toBe(true);
    expect(pushAllowedNow({ kind: 'guardian', severity: 'SEV2', now: night, timezone: TZ })).toBe(true);
    expect(pushAllowedNow({ kind: 'ops_reply', now: night, timezone: TZ })).toBe(true);
  });
});
