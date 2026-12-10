export { mockLLM } from '../ai/mockLlm';
/** Mock adapters: the default. Good enough to demo end to end with no keys. */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  bookings,
  fileBlobs,
  mockFlightStatus,
  notificationsLog,
  smsLog,
  supplierPriceRules,
  type Db,
} from '@ht/db';
import { env } from '../env';
import type {
  DailyWeather,
  DriverStatus,
  EditRequest,
  FlightAdapter,
  PaymentAdapter,
  PushAdapter,
  SmsAdapter,
  StorageAdapter,
  SupplierAdapter,
  WeatherAdapter,
} from './types';

type GetDb = () => Promise<Db>;

export function mockFlights(getDb: GetDb): FlightAdapter {
  return {
    async getStatus(flightNo, date) {
      const db = await getDb();
      const [row] = await db
        .select()
        .from(mockFlightStatus)
        .where(and(eq(mockFlightStatus.flightNo, flightNo), eq(mockFlightStatus.date, date)))
        .limit(1);
      return {
        flightNo,
        date,
        status: row?.status ?? 'scheduled',
        delayMinutes: row?.delayMinutes ?? 0,
        gate: row?.gate ?? null,
        terminal: row?.terminal ?? null,
        source: 'mock',
      };
    },
  };
}

/** Fixed forecast. `rainy` = a wet-season day (80% rain), used for repeatable demos (`MOCK_WEATHER=rainy`). */
export function mockWeather(kind: 'clear' | 'rainy' = 'clear'): WeatherAdapter {
  return {
    async getDaily(_lat, _lng, date): Promise<DailyWeather> {
      return kind === 'rainy'
        ? {
            date,
            tempMaxC: 30,
            tempMinC: 23,
            rainProbabilityMax: 80,
            weatherCode: 61,
            summary: 'Afternoon showers',
            source: 'mock',
          }
        : {
            date,
            tempMaxC: 31,
            tempMinC: 24,
            rainProbabilityMax: 20,
            weatherCode: 2,
            summary: 'Partly cloudy',
            source: 'mock',
          };
    },
  };
}

export function mockSms(getDb: GetDb): SmsAdapter {
  return {
    async send(to, body, opts) {
      const db = await getDb();
      const [row] = await db
        .insert(smsLog)
        .values({ direction: 'out', phone: to, body, ticketId: opts?.ticketId ?? null })
        .returning({ id: smsLog.id });
      console.log(`[sms:mock] → ${to}: ${body}`);
      return { id: row!.id };
    },
    async parseInbound(req) {
      const ct = req.headers.get('content-type') ?? '';
      if (ct.includes('application/json')) {
        const j = (await req.json()) as { from?: string; From?: string; body?: string; Body?: string };
        return { from: j.from ?? j.From ?? '', body: j.body ?? j.Body ?? '' };
      }
      const f = await req.formData();
      return {
        from: String(f.get('From') ?? f.get('from') ?? ''),
        body: String(f.get('Body') ?? f.get('body') ?? ''),
      };
    },
  };
}

export function mockPayments(): PaymentAdapter {
  return {
    async createOrder(amountPaise, ref) {
      return { id: `order_mock_${randomUUID().slice(0, 12)}`, amountPaise, ref, provider: 'mock' };
    },
    async verify(p) {
      // The mock payment sheet posts { status: 'success' | 'failed', orderId }.
      return !!p && typeof p === 'object' && (p as { status?: string }).status === 'success';
    },
    async refund(paymentId, amountPaise) {
      return { id: `rfnd_mock_${randomUUID().slice(0, 12)}`, paymentId, amountPaise, status: 'processed' };
    },
  };
}

export function mockSuppliers(getDb: GetDb, opts: { applyDelayMs?: number } = {}): SupplierAdapter {
  const delay = opts.applyDelayMs ?? 2000;
  return {
    async quote(c: EditRequest) {
      const db = await getDb();
      const [rule] = await db
        .select()
        .from(supplierPriceRules)
        .where(and(eq(supplierPriceRules.bookingId, c.bookingId), eq(supplierPriceRules.kind, c.kind)))
        .limit(1);
      if (!rule) return { available: false, pricePaise: 0, terms: 'No supplier rule for this change.' };
      return { available: rule.available, pricePaise: rule.pricePaise, label: rule.label ?? undefined };
    },
    async apply(c) {
      await new Promise((r) => setTimeout(r, delay));
      const db = await getDb();
      const [b] = await db
        .select({ mockFail: bookings.mockFail })
        .from(bookings)
        .where(eq(bookings.id, c.bookingId))
        .limit(1);
      if (!b) return { ok: false, error: 'booking_not_found' };
      if (b.mockFail) return { ok: false, error: 'Supplier could not confirm the change.' };
      return { ok: true, supplierRef: `SUP-${randomUUID().slice(0, 8).toUpperCase()}` };
    },
    async notify(bookingId, msg) {
      console.log(`[supplier:mock] notify ${bookingId}: ${msg}`);
    },
    async driverStatus(bookingId): Promise<DriverStatus> {
      const db = await getDb();
      const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      const d = (b?.details ?? {}) as {
        driver?: { name?: string; vehicle?: string; plate?: string; phone?: string };
        mock?: { checkedIn?: boolean; etaMinutes?: number };
      };
      return {
        bookingId,
        driverName: d.driver?.name ?? null,
        vehicle: d.driver?.vehicle ?? null,
        plate: d.driver?.plate ?? null,
        phone: d.driver?.phone ?? null,
        checkedIn: d.mock?.checkedIn ?? false,
        etaMinutes: d.mock?.etaMinutes ?? null,
      };
    },
  };
}

/** Signed, short-lived file URLs: /api/files/{id}?exp=…&sig=… (HMAC with JWT_SECRET). */
export function signFileUrl(fileId: string, ttlSec: number, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + ttlSec;
  const sig = createHmac('sha256', env().JWT_SECRET).update(`${fileId}.${exp}`).digest('base64url');
  return `/api/files/${fileId}?exp=${exp}&sig=${sig}`;
}

export function verifyFileSignature(
  fileId: string,
  exp: string | null,
  sig: string | null,
  now = Date.now(),
): boolean {
  if (!exp || !sig || Number(exp) * 1000 < now) return false;
  const expected = createHmac('sha256', env().JWT_SECRET).update(`${fileId}.${exp}`).digest('base64url');
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function mockStorage(getDb: GetDb): StorageAdapter {
  return {
    async put(path, data, contentType) {
      const db = await getDb();
      const bytes = Buffer.isBuffer(data) ? data : Buffer.from(await data.arrayBuffer());
      const [row] = await db
        .insert(fileBlobs)
        .values({ contentType, filename: path.split('/').pop() ?? path, bytes, size: bytes.length })
        .returning({ id: fileBlobs.id });
      return row!.id;
    },
    async signedUrl(fileId, ttlSec) {
      return signFileUrl(fileId, ttlSec);
    },
  };
}

export function mockPush(getDb: GetDb): PushAdapter {
  return {
    async send(profileId, title, body, data) {
      const db = await getDb();
      await db.insert(notificationsLog).values({ profileId, title, body, data: data ?? null });
      console.log(`[push:mock${data?.inboxOnly ? ' inbox-only' : ''}] → ${profileId}: ${title} — ${body}`);
    },
  };
}
