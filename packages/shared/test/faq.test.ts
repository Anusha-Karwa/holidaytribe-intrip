import { describe, expect, it } from 'vitest';
import { buildOfflineFaq } from '../src/faq';

const pack = {
  trip: {
    code: 'HT-BALI-2412',
    title: 'Bali Family Holiday',
    timezone: 'Asia/Makassar',
    tripExpertName: 'Nikita Rao',
    tripExpertPhone: '+919800000111',
  },
  bookings: [
    {
      id: 'h1',
      type: 'hotel',
      title: 'Sawah Indah Villas',
      startAt: '2026-12-24T06:00:00Z',
      endAt: '2026-12-27T03:00:00Z',
      dayIndex: 1,
      locationName: 'Ubud',
      addressEn: 'Jl Raya Sayan 8',
      addressLocal: 'Vila Sawah Indah',
      supplierName: null,
      supplierPhone: '+62361970001',
      details: { checkIn: '14:00', checkOut: '11:00', mealPlan: 'Breakfast included' },
      inclusions: [],
      cancellationTerms: null,
    },
    {
      id: 't1',
      type: 'transfer',
      title: 'Airport → Ubud',
      startAt: '2026-12-23T18:10:00Z',
      endAt: null,
      dayIndex: 1,
      locationName: 'Gate 2',
      addressEn: null,
      addressLocal: null,
      supplierName: null,
      supplierPhone: null,
      details: { driver: { name: 'Made Wirawan', plate: 'DK 1234 AB' } },
      inclusions: [],
      cancellationTerms: null,
    },
  ],
  kit: [
    {
      section: 'emergency',
      city: null,
      isSample: false,
      content: { numbers: [{ label: 'All emergencies', number: '112' }] },
    },
  ],
};

describe('buildOfflineFaq', () => {
  const faq = buildOfflineFaq(pack);
  it('answers the hotel phone number from pack data', () => {
    expect(faq.find((f) => f.id === 'h1:phone')?.a).toContain('+62361970001');
  });
  it('gives pickup time in trip-local time', () => {
    expect(faq.find((f) => f.id === 't1:pickup')?.a).toContain('02:10');
  });
  it('names the driver and plate', () => {
    expect(faq.find((f) => f.id === 't1:driver')?.a).toBe('Made Wirawan, DK 1234 AB.');
  });
  it('includes emergency numbers and the trip expert', () => {
    expect(faq.find((f) => f.id === 'kit:emergency')?.a).toContain('112');
    expect(faq.find((f) => f.id === 'trip:expert')?.a).toContain('Nikita Rao');
  });
});
