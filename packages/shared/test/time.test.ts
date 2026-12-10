import { describe, expect, it } from 'vitest';
import {
  addDaysToDateString,
  diffDateStrings,
  formatIST,
  formatTripDay,
  formatTripTime,
  isNight,
  localDateString,
  zonedToUtc,
} from '../src/time';

const BALI = 'Asia/Makassar'; // UTC+8

describe('time', () => {
  it('converts trip-local wall time to UTC', () => {
    expect(zonedToUtc('2026-12-24T01:40', BALI).toISOString()).toBe('2026-12-23T17:40:00.000Z');
  });
  it('gives the trip-local date, which can differ from UTC date', () => {
    const instant = new Date('2026-12-23T17:40:00Z');
    expect(localDateString(instant, BALI)).toBe('2026-12-24');
    expect(localDateString(instant, 'UTC')).toBe('2026-12-23');
  });
  it('formats trip time with IST secondary', () => {
    const instant = new Date('2026-12-23T17:40:00Z');
    expect(formatTripTime(instant, BALI)).toBe('01:40');
    expect(formatIST(instant)).toBe('23:10 IST');
    expect(formatTripDay(instant, BALI)).toBe('Thu 24 Dec');
  });
  it('does calendar arithmetic on date strings, across months and years', () => {
    expect(addDaysToDateString('2026-12-30', 3)).toBe('2027-01-02');
    expect(diffDateStrings('2026-12-24', '2027-01-01')).toBe(8);
    expect(diffDateStrings('2027-01-01', '2026-12-24')).toBe(-8);
  });
  it('detects night (22:00–06:00) in trip-local time', () => {
    expect(isNight(zonedToUtc('2026-12-24T02:00', BALI), BALI)).toBe(true);
    expect(isNight(zonedToUtc('2026-12-24T22:00', BALI), BALI)).toBe(true);
    expect(isNight(zonedToUtc('2026-12-24T06:00', BALI), BALI)).toBe(false);
    expect(isNight(zonedToUtc('2026-12-24T14:00', BALI), BALI)).toBe(false);
  });
});
