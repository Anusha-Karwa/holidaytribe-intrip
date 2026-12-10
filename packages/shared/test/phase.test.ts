import { describe, expect, it } from 'vitest';
import { daysUntilStart, effectiveNow, getTripPhase, tripDayIndex, tripNights } from '../src/phase';
import { zonedToUtc } from '../src/time';

const bali = { startDate: '2026-12-24', endDate: '2026-12-31', timezone: 'Asia/Makassar' };
const at = (local: string) => zonedToUtc(local, bali.timezone);

describe('getTripPhase', () => {
  it('is pre_trip 14 days before', () => {
    expect(getTripPhase(bali, at('2026-12-10T10:00'))).toBe('pre_trip');
  });
  it('is pre_trip one minute before local midnight of start day', () => {
    expect(getTripPhase(bali, at('2026-12-23T23:59'))).toBe('pre_trip');
  });
  it('is in_trip at local midnight of start day', () => {
    expect(getTripPhase(bali, at('2026-12-24T00:00'))).toBe('in_trip');
  });
  it('is in_trip at the 01:30 arrival', () => {
    expect(getTripPhase(bali, at('2026-12-24T01:30'))).toBe('in_trip');
  });
  it('uses the trip timezone, not UTC (UTC date still the day before)', () => {
    // 2026-12-23T17:00Z = 01:00 on the 24th in Bali
    expect(getTripPhase(bali, new Date('2026-12-23T17:00:00Z'))).toBe('in_trip');
    expect(getTripPhase({ ...bali, timezone: 'UTC' }, new Date('2026-12-23T17:00:00Z'))).toBe('pre_trip');
  });
  it('is in_trip throughout the return day', () => {
    expect(getTripPhase(bali, at('2026-12-31T23:59'))).toBe('in_trip');
  });
  it('is post_trip the day after return', () => {
    expect(getTripPhase(bali, at('2027-01-01T00:00'))).toBe('post_trip');
    expect(getTripPhase(bali, at('2027-01-15T09:00'))).toBe('post_trip');
  });
});

describe('trip day helpers', () => {
  it('counts days until start', () => {
    expect(daysUntilStart(bali, at('2026-12-10T10:00'))).toBe(14);
    expect(daysUntilStart(bali, at('2026-12-24T10:00'))).toBe(0);
  });
  it('gives 1-based day index', () => {
    expect(tripDayIndex(bali, at('2026-12-24T10:00'))).toBe(1);
    expect(tripDayIndex(bali, at('2026-12-26T14:00'))).toBe(3);
  });
  it('counts nights', () => {
    expect(tripNights(bali)).toBe(7);
  });
  it('prefers the demo clock', () => {
    const real = new Date('2026-12-10T00:00:00Z');
    expect(effectiveNow(null, real)).toBe(real);
    expect(effectiveNow('2026-12-26T06:00:00Z', real).toISOString()).toBe('2026-12-26T06:00:00.000Z');
  });
});
