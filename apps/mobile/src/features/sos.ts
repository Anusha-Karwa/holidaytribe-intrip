import fallback from '../../assets/sos-fallback.json';
import type { TripPack } from '../offline/types';

export interface SosNumber {
  label: string;
  number: string;
}
export interface SosPlace {
  name: string;
  phone: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  verify?: boolean;
  distanceKm?: number | null;
}
export interface SosInfo {
  source: 'pack' | 'fallback';
  tripCode: string | null;
  country: string;
  numbers: SosNumber[];
  hotel: SosPlace | null;
  hospitals: SosPlace[];
  embassy: SosPlace | null;
  expert: { name: string; phone: string } | null;
}

type Fallback = {
  default: { country: string; numbers: SosNumber[] };
  countries: Record<
    string,
    {
      numbers: SosNumber[];
      embassy?: { name: string; phone: string; address: string; verifyBeforeLaunch?: boolean };
    }
  >;
};
const FB = fallback as unknown as Fallback;

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** The hotel the traveller is in now (or the next one before the trip). */
export function currentHotel(pack: TripPack, now: Date) {
  const hotels = [...pack.emergency.hotels].sort((a, b) => a.startAt.localeCompare(b.startAt));
  const t = now.getTime();
  return (
    hotels.find(
      (h) =>
        new Date(h.startAt).getTime() - 12 * 3600_000 <= t && (!h.endAt || t <= new Date(h.endAt).getTime()),
    ) ??
    hotels.find((h) => new Date(h.startAt).getTime() > t) ??
    hotels[hotels.length - 1] ??
    null
  );
}

/**
 * Everything the SOS screen shows, from the saved trip pack (SQLite) or the bundled fallback.
 * Never needs the network.
 */
export function buildSosInfo(
  pack: TripPack | null,
  now: Date,
  here?: { lat: number; lng: number } | null,
): SosInfo {
  if (!pack) {
    return {
      source: 'fallback',
      tripCode: null,
      country: FB.default.country,
      numbers: FB.default.numbers,
      hotel: null,
      hospitals: [],
      embassy: null,
      expert: null,
    };
  }
  const country = pack.trip.destinationCountry;
  const fb = FB.countries[country];
  const emergency = pack.kit.find((k) => k.section === 'emergency');
  const numbers = (
    (emergency?.content.numbers as SosNumber[] | undefined) ??
    fb?.numbers ??
    FB.default.numbers
  ).slice();
  const h = currentHotel(pack, now);
  const hotel: SosPlace | null = h
    ? { name: h.title, phone: h.phone, address: h.addressLocal ?? h.addressEn, lat: h.lat, lng: h.lng }
    : null;
  const origin = here ?? (h?.lat != null && h.lng != null ? { lat: h.lat, lng: h.lng } : null);
  const hospitals = (
    (emergency?.content.hospitals as
      { name: string; phone: string; lat: number; lng: number }[] | undefined) ?? []
  )
    .map((x) => ({
      name: x.name,
      phone: x.phone,
      lat: x.lat,
      lng: x.lng,
      distanceKm: origin ? distanceKm(origin, x) : null,
    }))
    .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  const e = pack.kit.find((k) => k.section === 'embassy')?.content;
  const embassy: SosPlace | null = e
    ? {
        name: String(e.name),
        phone: (e.phone as string) ?? null,
        address: (e.address as string) ?? null,
        lat: (e.lat as number) ?? null,
        lng: (e.lng as number) ?? null,
        verify: !!e.verifyBeforeLaunch,
      }
    : fb?.embassy
      ? { name: fb.embassy.name, phone: fb.embassy.phone, address: fb.embassy.address, verify: true }
      : null;
  const expert =
    pack.emergency.tripExpertName && pack.emergency.tripExpertPhone
      ? { name: pack.emergency.tripExpertName, phone: pack.emergency.tripExpertPhone }
      : null;
  return {
    source: 'pack',
    tripCode: pack.emergency.tripCode,
    country,
    numbers,
    hotel,
    hospitals,
    embassy,
    expert,
  };
}
