import {
  dayCaptions,
  dayForPhoto,
  routeMap,
  shareMessage,
  storyStats,
  tripDays,
} from '../src/features/story';
import type { TripPack } from '../src/offline/types';

const b = (o: Record<string, unknown>) => ({
  status: 'confirmed',
  lat: null,
  lng: null,
  locationName: null,
  dayIndex: 1,
  ...o,
});

const pack = {
  trip: {
    destinationCountry: 'Indonesia',
    destinationCities: ['Ubud', 'Seminyak', 'Ubud'],
    startDate: '2026-12-24',
    endDate: '2026-12-30',
  },
  bookings: [
    b({
      id: 'h1',
      type: 'hotel',
      title: 'Ubud villa',
      startAt: '2026-12-24T08:00:00Z',
      lat: -8.5069,
      lng: 115.2625,
    }),
    b({
      id: 'a1',
      type: 'activity',
      title: 'Monkey Forest',
      startAt: '2026-12-25T02:00:00Z',
      dayIndex: 2,
      lat: -8.5188,
      lng: 115.2585,
    }),
    b({
      id: 'a2',
      type: 'activity',
      title: 'Cancelled rafting',
      startAt: '2026-12-25T05:00:00Z',
      dayIndex: 2,
      status: 'cancelled',
      lat: 0,
      lng: 0,
    }),
    b({
      id: 'h2',
      type: 'hotel',
      title: 'Seminyak hotel',
      startAt: '2026-12-27T08:00:00Z',
      dayIndex: 4,
      lat: -8.6913,
      lng: 115.1682,
    }),
    b({
      id: 'a3',
      type: 'activity',
      title: 'Kecak at Uluwatu',
      startAt: '2026-12-28T10:00:00Z',
      dayIndex: 5,
      lat: -8.8291,
      lng: 115.0849,
    }),
  ],
} as unknown as TripPack;

test('stats: days inclusive, unique cities, live activities, rough km', () => {
  const s = storyStats(pack);
  expect(s).toMatchObject({ days: 7, cities: 2, activities: 2 });
  // Ubud → Monkey Forest → Seminyak → Uluwatu ≈ 1.4 + 22.9 + 17.9 km; the cancelled (0,0) stop is ignored.
  expect(s.km).toBeGreaterThan(38);
  expect(s.km).toBeLessThan(46);
});

test('tripDays never below 1', () => {
  expect(tripDays('2026-12-24', '2026-12-24')).toBe(1);
});

test('route map fits the box and keeps trip order', () => {
  const pts = routeMap(pack, 300, 200, 16);
  expect(pts.map((p) => p.label)).toEqual([
    'Ubud villa',
    'Monkey Forest',
    'Seminyak hotel',
    'Kecak at Uluwatu',
  ]);
  for (const p of pts) {
    expect(p.x).toBeGreaterThanOrEqual(16);
    expect(p.x).toBeLessThanOrEqual(284);
    expect(p.y).toBeGreaterThanOrEqual(16);
    expect(p.y).toBeLessThanOrEqual(184);
  }
  // North (Ubud) is drawn above south (Uluwatu).
  expect(pts[0]!.y).toBeLessThan(pts[3]!.y);
  // A return visit to the villa is not drawn twice.
  const back = {
    bookings: [...pack.bookings, { ...pack.bookings[0]!, id: 'h3', startAt: '2026-12-29T08:00:00Z' }],
  };
  expect(routeMap(back as unknown as TripPack, 300, 200)).toHaveLength(4);
  expect(routeMap({ bookings: [] } as unknown as TripPack, 300, 200)).toEqual([]);
});

test('one caption per day, activity first, city fallback', () => {
  const c = dayCaptions(pack);
  expect(c).toHaveLength(7);
  expect(c[0]).toBe('Ubud villa');
  expect(c[1]).toBe('Monkey Forest');
  expect(c[2]).toBe('Ubud');
  expect(c[4]).toBe('Kecak at Uluwatu');
});

test('photos spread evenly over days', () => {
  expect([0, 1, 2, 3, 4, 5].map((i) => dayForPhoto(i, 6, 3))).toEqual([0, 0, 1, 1, 2, 2]);
  expect(dayForPhoto(11, 12, 7)).toBe(6);
  expect(dayForPhoto(0, 0, 7)).toBe(0);
});

test('share message carries the referral link only when present', () => {
  const s = { days: 7, cities: 2, activities: 4, km: 1234 };
  expect(shareMessage(s, 'Bali', null)).toBe('7 days in Bali · 4 experiences · ~1,234 km.');
  expect(shareMessage(s, 'Bali', 'https://x/r/PRIYA1500')).toContain('https://x/r/PRIYA1500');
});
