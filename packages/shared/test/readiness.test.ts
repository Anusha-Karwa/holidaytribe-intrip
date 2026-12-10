import { describe, expect, it } from 'vitest';
import { computeReadiness } from '../src/readiness';
import { demoPresetInstant } from '../src/demo';
import { getTripPhase } from '../src/phase';

describe('computeReadiness', () => {
  const base = {
    visaStatus: 'submitted' as const,
    members: 6,
    passportsUploaded: 2,
    hasInsurance: true,
    forexPlanned: false,
    packingDone: false,
    offlinePackDownloaded: false,
  };
  it('gives partial credit for submitted visa and some passports', () => {
    const r = computeReadiness(base);
    // (0.5 + 2/6 + 1 + 0 + 0 + 0) / 6 = 0.3055 → 31%
    expect(r.percent).toBe(31);
    expect(r.items.find((x) => x.key === 'passports')?.detail).toBe('2/6');
  });
  it('is 100% when all done', () => {
    expect(
      computeReadiness({
        ...base,
        visaStatus: 'approved',
        passportsUploaded: 6,
        forexPlanned: true,
        packingDone: true,
        offlinePackDownloaded: true,
      }).percent,
    ).toBe(100);
  });
  it('treats not_required visa as done', () => {
    expect(computeReadiness({ ...base, visaStatus: 'not_required' }).items[0]?.done).toBe(true);
  });
});

describe('demo presets land in the right phase', () => {
  const trip = { startDate: '2026-12-24', endDate: '2026-12-31', timezone: 'Asia/Makassar' };
  it.each([
    ['day-14', 'pre_trip'],
    ['day-1', 'pre_trip'],
    ['arrival', 'in_trip'],
    ['day3-1400', 'in_trip'],
    ['after-return', 'post_trip'],
  ] as const)('%s → %s', (preset, phase) => {
    expect(getTripPhase(trip, demoPresetInstant(trip, preset))).toBe(phase);
  });
  it('arrival is 01:30 local on day 1', () => {
    expect(demoPresetInstant(trip, 'arrival').toISOString()).toBe('2026-12-23T17:30:00.000Z');
  });
});
