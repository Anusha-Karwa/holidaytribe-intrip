import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { bookings, notificationsLog, smsLog } from '@ht/db';
import { PERSONAS, sid } from '@ht/db/seed';
import {
  mockFlights,
  mockLLM,
  mockPayments,
  mockPush,
  mockSms,
  mockStorage,
  mockSuppliers,
  mockWeather,
} from '@/lib/adapters/mock';
import { openMeteoWeather, weatherSummary } from '@/lib/adapters/openMeteo';
import { getDb, getDbHandle } from '@/lib/db';

beforeAll(async () => {
  await getDbHandle();
});

describe('Open-Meteo weather (real adapter)', () => {
  it('parses the daily forecast', async () => {
    const fakeFetch = (async () =>
      Response.json({
        daily: {
          temperature_2m_max: [31.2],
          temperature_2m_min: [23.9],
          precipitation_probability_max: [80],
          weather_code: [61],
        },
      })) as unknown as typeof fetch;
    const w = await openMeteoWeather(mockWeather(), fakeFetch).getDaily(-8.5, 115.26, '2026-12-26');
    expect(w).toMatchObject({
      tempMaxC: 31.2,
      rainProbabilityMax: 80,
      summary: 'Rain',
      source: 'open-meteo',
    });
  });
  it('falls back to the mock when the API fails', async () => {
    const failing = (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
    const w = await openMeteoWeather(mockWeather(), failing).getDaily(-8.5, 115.26, '2027-06-01');
    expect(w.source).toBe('mock');
  });
  it('summarises WMO codes', () => {
    expect(weatherSummary(0)).toBe('Clear sky');
    expect(weatherSummary(95)).toBe('Thunderstorms');
  });
});

describe('mock adapters', () => {
  it('flights read mock_flight_status', async () => {
    const db = await getDb();
    const [b] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, sid('booking:bali-flight-out')));
    const date = b!.startAt.toISOString().slice(0, 10);
    // seeded with trip-local date of departure; DEL 18:30 WITA = 10:30 UTC, same calendar date
    const s = await mockFlights(getDb).getStatus('6E 1603', date);
    expect(s).toMatchObject({ flightNo: '6E 1603', status: 'scheduled', delayMinutes: 0, source: 'mock' });
  });
  it('suppliers quote from supplier_price_rules', async () => {
    const sup = mockSuppliers(getDb, { applyDelayMs: 0 });
    const q = await sup.quote({
      bookingId: sid('booking:bali-hotel-seminyak'),
      kind: 'extra_night',
      payload: {},
    });
    expect(q).toMatchObject({ available: true, pricePaise: 1400000 });
    const none = await sup.quote({
      bookingId: sid('booking:bali-hotel-ubud'),
      kind: 'room_upgrade',
      payload: {},
    });
    expect(none.available).toBe(false);
  });
  it('supplier apply fails when bookings.mock_fail = true', async () => {
    const db = await getDb();
    const sup = mockSuppliers(getDb, { applyDelayMs: 0 });
    const id = sid('booking:bali-act-waterbom');
    expect((await sup.apply({ bookingId: id, kind: 'cancel_activity', payload: {} })).ok).toBe(true);
    await db.update(bookings).set({ mockFail: true }).where(eq(bookings.id, id));
    expect((await sup.apply({ bookingId: id, kind: 'cancel_activity', payload: {} })).ok).toBe(false);
    await db.update(bookings).set({ mockFail: false }).where(eq(bookings.id, id));
  });
  it('driver status comes from the booking', async () => {
    const d = await mockSuppliers(getDb).driverStatus(sid('booking:bali-transfer-arrival'));
    expect(d).toMatchObject({ driverName: 'Made Wirawan', plate: 'DK 1234 AB', checkedIn: true });
  });
  it('SMS writes to sms_log and parses inbound form posts', async () => {
    const sms = mockSms(getDb);
    const { id } = await sms.send('+919810000001', 'HT test');
    const [row] = await (await getDb()).select().from(smsLog).where(eq(smsLog.id, id));
    expect(row).toMatchObject({ direction: 'out', body: 'HT test' });
    const form = new URLSearchParams({ From: '+919810000001', Body: 'HT HT-BALI-2412 | driver | SEV1' });
    const parsed = await sms.parseInbound(
      new Request('http://x', {
        method: 'POST',
        body: form,
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      }),
    );
    expect(parsed).toEqual({ from: '+919810000001', body: 'HT HT-BALI-2412 | driver | SEV1' });
  });
  it('push writes to notifications_log', async () => {
    await mockPush(getDb).send(PERSONAS.priya.id, 'Visa approved', 'Your e-VOA is approved.');
    const rows = await (
      await getDb()
    )
      .select()
      .from(notificationsLog)
      .where(eq(notificationsLog.profileId, PERSONAS.priya.id));
    expect(rows.some((r) => r.title === 'Visa approved')).toBe(true);
  });
  it('payments: verify only on success; refunds processed', async () => {
    const p = mockPayments();
    const o = await p.createOrder(420000, 'edit_1');
    expect(o).toMatchObject({ amountPaise: 420000, provider: 'mock' });
    expect(await p.verify({ status: 'success', orderId: o.id })).toBe(true);
    expect(await p.verify({ status: 'failed', orderId: o.id })).toBe(false);
    expect((await p.refund('pay_1', 350000)).status).toBe('processed');
  });
  it('storage stores bytes and returns a signed URL', async () => {
    const st = mockStorage(getDb);
    const fileId = await st.put('trips/x/passport.jpg', Buffer.from('jpegbytes'), 'image/jpeg');
    expect(await st.signedUrl(fileId, 60)).toMatch(new RegExp(`^/api/files/${fileId}\\?exp=\\d+&sig=`));
  });
  it('mock LLM embeds deterministically at 768 dims', async () => {
    const [a, b] = await mockLLM().embed(['veg food', 'veg food']);
    expect(a).toHaveLength(768);
    expect(a).toEqual(b);
  });
});

describe('mock weather', () => {
  it('rainy mode is a fixed wet-season day', async () => {
    const w = await mockWeather('rainy').getDaily(-8.5, 115.26, '2026-12-26');
    expect(w).toMatchObject({ rainProbabilityMax: 80, source: 'mock' });
    expect((await mockWeather().getDaily(0, 0, '2026-12-26')).rainProbabilityMax).toBe(20);
  });
});
