import { buildSosInfo, currentHotel, distanceKm } from '../src/features/sos';
import { ndjsonParser } from '../src/features/avniStream';
import { answerOffline } from '../src/features/offlineAnswer';
import type { TripPack } from '../src/offline/types';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

const pack = {
  version: 1,
  trip: {
    id: 't1',
    code: 'HT-BALI-2412',
    title: 'Bali',
    destinationCountry: 'Indonesia',
    destinationCities: ['Ubud'],
    startDate: '2026-12-24',
    endDate: '2026-12-30',
    timezone: 'Asia/Makassar',
  },
  members: [],
  bookings: [
    {
      id: 'b1',
      type: 'activity',
      title: 'Kecak Fire Dance at Uluwatu',
      status: 'confirmed',
      startAt: '2026-12-26T10:00:00Z',
    },
  ],
  documents: [],
  kit: [
    {
      id: 'k1',
      section: 'emergency',
      country: 'Indonesia',
      city: null,
      isSample: false,
      content: {
        numbers: [{ label: 'All emergencies', number: '112' }],
        hospitals: [
          { name: 'Far Hospital', phone: '1', lat: -8.8, lng: 115.2 },
          { name: 'Near Hospital', phone: '2', lat: -8.51, lng: 115.26 },
        ],
      },
    },
    {
      id: 'k2',
      section: 'embassy',
      country: 'Indonesia',
      city: null,
      isSample: true,
      content: {
        name: 'Consulate General of India, Bali',
        phone: '+62',
        address: 'Denpasar',
        verifyBeforeLaunch: true,
      },
    },
  ],
  addons: [],
  faq: [
    {
      id: 'f1',
      q: 'What is the address of Sawah Indah Villas?',
      a: 'Jl. Raya Ubud 12, Ubud',
      keywords: ['hotel', 'address', 'stay'],
    },
    {
      id: 'f2',
      q: 'What time is the pickup for Airport → Ubud transfer?',
      a: '02:10 at Arrival Gate 2',
      keywords: ['pickup', 'driver', 'transfer'],
    },
  ],
  emergency: {
    tripCode: 'HT-BALI-2412',
    tripExpertName: 'Neha',
    tripExpertPhone: '+91',
    hotels: [
      {
        id: 'h1',
        title: 'Sawah Indah Villas, Ubud',
        phone: '+62 1',
        addressEn: 'Ubud',
        addressLocal: null,
        startAt: '2026-12-24T20:00:00Z',
        endAt: '2026-12-27T04:00:00Z',
        lat: -8.5,
        lng: 115.26,
      },
      {
        id: 'h2',
        title: 'Seminyak Resort',
        phone: '+62 2',
        addressEn: 'Seminyak',
        addressLocal: null,
        startAt: '2026-12-27T07:00:00Z',
        endAt: '2026-12-30T04:00:00Z',
        lat: -8.69,
        lng: 115.16,
      },
    ],
  },
} as unknown as TripPack;

describe('SOS info (offline)', () => {
  it('falls back to bundled numbers with no saved trip', () => {
    const s = buildSosInfo(null, new Date());
    expect(s.source).toBe('fallback');
    expect(s.numbers[0]!.number).toBe('112');
  });
  it('uses the saved trip: local number, current hotel, nearest hospital, embassy flagged', () => {
    const s = buildSosInfo(pack, new Date('2026-12-25T12:00:00Z'));
    expect(s.tripCode).toBe('HT-BALI-2412');
    expect(s.hotel?.name).toBe('Sawah Indah Villas, Ubud');
    expect(s.hospitals[0]!.name).toBe('Near Hospital');
    expect(s.embassy?.verify).toBe(true);
    expect(s.expert?.name).toBe('Neha');
  });
  it('current hotel moves with the trip', () => {
    expect(currentHotel(pack, new Date('2026-12-28T12:00:00Z'))?.title).toBe('Seminyak Resort');
    expect(currentHotel(pack, new Date('2026-12-10T12:00:00Z'))?.title).toBe('Sawah Indah Villas, Ubud');
  });
  it('distance is sensible', () => {
    expect(distanceKm({ lat: -8.5, lng: 115.26 }, { lat: -8.69, lng: 115.16 })).toBeGreaterThan(20);
  });
});

describe('offline answers', () => {
  const night = new Date('2026-12-25T18:00:00Z'); // 02:00 in Bali, in-trip
  it('answers from the saved trip', () => {
    const a = answerOffline(pack, 'hotel address', night);
    expect(a.kind).toBe('answer');
    if (a.kind === 'answer') expect(a.entries[0]!.a).toContain('Ubud');
  });
  it('urgent messages never get a canned answer', () => {
    const a = answerOffline(pack, 'bhai driver nahi aaya airport pe', night);
    expect(a).toMatchObject({ kind: 'urgent', severity: 'SEV1', topic: 'transfer' });
  });
  it('the booked Kecak Fire Dance is not urgent', () => {
    expect(answerOffline(pack, 'what time is the kecak fire dance', night).kind).not.toBe('urgent');
  });
  it('unknown questions return none', () => {
    expect(answerOffline(pack, 'zzqx', night).kind).toBe('none');
  });
});

describe('NDJSON parser', () => {
  it('handles events split across chunks', () => {
    const out: unknown[] = [];
    const p = ndjsonParser((e) => out.push(e));
    p.push('{"type":"tool","name":"get_driver_status"}\n{"type":"te');
    p.push('xt","delta":"Hi"}\n');
    p.push('{"type":"done","messageId":"m1"}');
    p.end();
    expect(out).toEqual([
      { type: 'tool', name: 'get_driver_status' },
      { type: 'text', delta: 'Hi' },
      { type: 'done', messageId: 'm1' },
    ]);
  });
});
