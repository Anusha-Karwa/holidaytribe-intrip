/**
 * Trip Story (§15) — pure helpers, no native imports, so they are testable.
 * Photos never leave the device: nothing here touches the network.
 */
import type { Booking, TripPack } from '../offline/types';
import { distanceKm } from './sos';

export const MAX_STORY_PHOTOS = 12;
export const SLIDE_MS = 3200;

export interface StoryStats {
  days: number;
  cities: number;
  activities: number;
  km: number;
}

export interface RoutePoint {
  x: number;
  y: number;
  label: string;
}

const live = (b: Booking) => b.status !== 'cancelled';
const located = (b: Booking): b is Booking & { lat: number; lng: number } =>
  live(b) && typeof b.lat === 'number' && typeof b.lng === 'number';

/** Bookings with coordinates, in trip order. */
export function routeStops(pack: Pick<TripPack, 'bookings'>) {
  return pack.bookings
    .filter(located)
    .slice()
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
}

export function tripDays(startDate: string, endDate: string): number {
  const ms = Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`);
  return Math.max(1, Math.round(ms / 86_400_000) + 1);
}

/** Auto stats: days, cities, activities, rough km (haversine between consecutive stops). */
export function storyStats(pack: Pick<TripPack, 'trip' | 'bookings'>): StoryStats {
  const stops = routeStops(pack);
  let km = 0;
  for (let i = 1; i < stops.length; i++) km += distanceKm(stops[i - 1]!, stops[i]!);
  return {
    days: tripDays(pack.trip.startDate, pack.trip.endDate),
    cities: new Set(pack.trip.destinationCities).size,
    activities: pack.bookings.filter((b) => live(b) && b.type === 'activity').length,
    km: Math.round(km),
  };
}

/**
 * Projects stops into a `width × height` box (equirectangular, aspect kept, padded).
 * Repeat visits to the same place are drawn once so the line stays clean.
 */
export function routeMap(
  pack: Pick<TripPack, 'bookings'>,
  width: number,
  height: number,
  pad = 16,
): RoutePoint[] {
  // Each place once, in first-visit order (≈1 km grid), so airport ↔ hotel transfers don't zig-zag.
  const seen = new Set<string>();
  const stops = routeStops(pack).filter((s) => {
    const k = `${s.lat.toFixed(2)},${s.lng.toFixed(2)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (stops.length === 0) return [];
  const midLat = stops.reduce((s, p) => s + p.lat, 0) / stops.length;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const xs = stops.map((s) => s.lng * kx);
  const ys = stops.map((s) => -s.lat);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX || 1e-6;
  const spanY = Math.max(...ys) - minY || 1e-6;
  const scale = Math.min((width - 2 * pad) / spanX, (height - 2 * pad) / spanY);
  const offX = (width - spanX * scale) / 2;
  const offY = (height - spanY * scale) / 2;
  return stops.map((s, i) => ({
    x: Math.round((offX + (xs[i]! - minX) * scale) * 10) / 10,
    y: Math.round((offY + (ys[i]! - minY) * scale) * 10) / 10,
    label: s.locationName ?? s.title,
  }));
}

/** One caption per trip day (bookings use 1-based `dayIndex`): the day's activity, else its hotel, else the city. */
export function dayCaptions(pack: Pick<TripPack, 'trip' | 'bookings'>): string[] {
  const days = tripDays(pack.trip.startDate, pack.trip.endDate);
  const out: string[] = [];
  for (let d = 0; d < days; d++) {
    const todays = pack.bookings.filter((b) => live(b) && b.dayIndex === d + 1);
    const pick =
      todays.find((b) => b.type === 'activity') ??
      todays.find((b) => b.type === 'hotel') ??
      todays.find((b) => b.type === 'transfer' || b.type === 'flight');
    out.push(pick?.title ?? pack.trip.destinationCities[0] ?? pack.trip.destinationCountry);
  }
  return out;
}

/** Which trip day a photo belongs to when photos are spread evenly over the trip. */
export function dayForPhoto(index: number, photos: number, days: number): number {
  if (photos <= 0 || days <= 0) return 0;
  return Math.min(days - 1, Math.floor((index * days) / photos));
}

/** The words that travel with the shared card (photos stay local; only the card image is shared). */
export function shareMessage(stats: StoryStats, place: string, link: string | null): string {
  const base = `${stats.days} days in ${place} · ${stats.activities} experiences · ~${stats.km.toLocaleString('en-IN')} km.`;
  return link ? `${base} Planned with Holiday Tribe — get ₹1,500 off your first trip: ${link}` : base;
}
