import type { Phase } from './enums';
import { addDaysToDateString, diffDateStrings, localDateString } from './time';

export interface PhaseTrip {
  /** Trip-local start date "YYYY-MM-DD" (arrival day). */
  startDate: string;
  /** Trip-local end date "YYYY-MM-DD" (return / departure day). */
  endDate: string;
  timezone: string;
}

/**
 * Trip phase (BUILD_SPEC §8.3):
 * - pre_trip: before start_date (trip-local)
 * - in_trip: from start_date 00:00 up to end_date + 1 day 00:00 (i.e. through the whole return day)
 * - post_trip: from the day after the return day
 * `now` must be the trip's effective now (demo_clock.simulated_now when set), never the phone clock.
 */
export function getTripPhase(trip: PhaseTrip, now: Date): Phase {
  const today = localDateString(now, trip.timezone);
  if (today < trip.startDate) return 'pre_trip';
  if (today < addDaysToDateString(trip.endDate, 1)) return 'in_trip';
  return 'post_trip';
}

/** Days until departure (0 on start day, negative after). */
export function daysUntilStart(trip: PhaseTrip, now: Date): number {
  return diffDateStrings(localDateString(now, trip.timezone), trip.startDate);
}

/** 1-based trip day index (Day 1 = start date). <1 before the trip. */
export function tripDayIndex(trip: PhaseTrip, now: Date): number {
  return diffDateStrings(trip.startDate, localDateString(now, trip.timezone)) + 1;
}

/** Number of nights. */
export function tripNights(trip: Pick<PhaseTrip, 'startDate' | 'endDate'>): number {
  return diffDateStrings(trip.startDate, trip.endDate);
}

/** Effective "now" for a trip: the demo clock if set, otherwise the real clock. */
export function effectiveNow(
  simulatedNow: Date | string | null | undefined,
  realNow: Date = new Date(),
): Date {
  if (!simulatedNow) return realNow;
  return typeof simulatedNow === 'string' ? new Date(simulatedNow) : simulatedNow;
}
