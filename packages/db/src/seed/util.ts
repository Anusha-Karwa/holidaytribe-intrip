import { createHash } from 'node:crypto';
import { addDaysToDateString, zonedToUtc } from '@ht/shared';

/** Deterministic UUID from a name, so re-seeding keeps stable ids (app caches, deep links, tests). */
export function sid(name: string): string {
  const h = createHash('sha1').update(`holidaytribe:${name}`).digest('hex');
  const variant = ((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** UTC instant for "Day N at HH:mm" trip-local, where Day 1 = startDate. Day 0 = the day before. */
export function dayAt(startDate: string, day: number, hhmm: string, timezone: string): Date {
  return zonedToUtc(`${addDaysToDateString(startDate, day - 1)}T${hhmm}`, timezone);
}

export const rupees = (r: number) => Math.round(r * 100);
