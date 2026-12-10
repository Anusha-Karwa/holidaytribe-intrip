import { addDays, parseISO, format as formatDate } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

export const IST_TZ = 'Asia/Kolkata';

/** Trip-local calendar date "YYYY-MM-DD" for an instant. */
export function localDateString(instant: Date, timezone: string): string {
  return formatInTimeZone(instant, timezone, 'yyyy-MM-dd');
}

/** UTC instant for a wall-clock time in a timezone. `localDateTime` = "YYYY-MM-DDTHH:mm[:ss]". */
export function zonedToUtc(localDateTime: string, timezone: string): Date {
  return fromZonedTime(localDateTime, timezone);
}

/** Add whole days to a "YYYY-MM-DD" date string (calendar arithmetic, no timezone involved). */
export function addDaysToDateString(date: string, days: number): string {
  return formatDate(addDays(parseISO(date), days), 'yyyy-MM-dd');
}

/** Difference in calendar days b − a for "YYYY-MM-DD" strings. */
export function diffDateStrings(a: string, b: string): number {
  const ms = Date.UTC(...ymd(b)) - Date.UTC(...ymd(a));
  return Math.round(ms / 86_400_000);
}

function ymd(d: string): [number, number, number] {
  const [y, m, day] = d.split('-').map(Number);
  if (!y || !m || !day) throw new RangeError(`Invalid date string: ${d}`);
  return [y, m - 1, day];
}

/** "01:40" in trip-local time. */
export function formatTripTime(instant: Date, timezone: string): string {
  return formatInTimeZone(instant, timezone, 'HH:mm');
}

/** "23:10 IST" — the secondary India-time label. */
export function formatIST(instant: Date): string {
  return `${formatInTimeZone(instant, IST_TZ, 'HH:mm')} IST`;
}

/** "Tue 24 Dec" in trip-local time. */
export function formatTripDay(instant: Date, timezone: string): string {
  return formatInTimeZone(instant, timezone, 'EEE d MMM');
}

/** Wall-clock hour (0–23) in a timezone. */
export function localHour(instant: Date, timezone: string): number {
  return Number(formatInTimeZone(instant, timezone, 'H'));
}

/** True when the trip-local time is within [startHour, endHour) wrapping past midnight, e.g. 22→6. */
export function isWithinLocalHours(
  instant: Date,
  timezone: string,
  startHour: number,
  endHour: number,
): boolean {
  const h = localHour(instant, timezone);
  return startHour <= endHour ? h >= startHour && h < endHour : h >= startHour || h < endHour;
}

/** Night window used by triage context boosts and Guardian (22:00–06:00 trip-local). */
export function isNight(instant: Date, timezone: string): boolean {
  return isWithinLocalHours(instant, timezone, 22, 6);
}
