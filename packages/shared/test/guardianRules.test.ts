import { describe, expect, it } from 'vitest';
import {
  evaluateDriver,
  evaluateFlight,
  evaluateRain,
  FIXED_IT_REPLY,
  handledBeforeContact,
  shouldCallRealFlightApi,
  shouldCheckDriver,
  shouldCheckRain,
  shouldSmsGuardian,
  shouldWatchFlight,
  sourcesDisagree,
  travellerFixedIt,
} from '../src/guardianRules';
import { zonedToUtc } from '../src/time';

const TZ = 'Asia/Makassar'; // Bali, UTC+8
const at = (s: string) => zonedToUtc(s, TZ);
const MIN = 60_000;

const arrival = {
  id: 'f1',
  flightNo: '6E 1603',
  direction: 'outbound',
  departAt: at('2026-12-23T18:30:00'),
  arriveAt: at('2026-12-24T01:40:00'),
};
const returnFlight = {
  id: 'f2',
  flightNo: '6E 1604',
  direction: 'return',
  departAt: at('2026-12-30T14:00:00'),
  arriveAt: at('2026-12-30T20:00:00'),
};
const pickup = { id: 't1', title: 'Airport → Ubud', startAt: at('2026-12-24T02:10:00') };
const toAirport = { id: 't2', title: 'Hotel → airport', startAt: at('2026-12-30T10:00:00') };

describe('flight_delayed (arrival)', () => {
  it('delay 130 min → pickup moved to new arrival + 30 min, auto', () => {
    const d = evaluateFlight(arrival, { status: 'delayed', delayMinutes: 130 }, pickup, {
      timezone: TZ,
      hotelName: 'Sawah Indah Villas',
    })!;
    expect(d.kind).toBe('flight_delayed');
    expect(d.actionStatus).toBe('auto_done');
    expect(d.action).toMatchObject({ type: 'retime_transfer', transferId: 't1' });
    if (d.action.type !== 'retime_transfer') throw new Error();
    // 01:40 + 130 min = 03:50; + 30 = 04:20
    expect(d.action.newStartAt.toISOString()).toBe(at('2026-12-24T04:20:00').toISOString());
    expect(d.travellerMessage).toBe(
      "Your flight is 2h 10m late. I've moved your pickup to 04:20 and told Sawah Indah Villas. Nothing to do.",
    );
    expect(d.actionTaken).toMatch(/04:20/);
  });
  it('exactly 45 min triggers; 44 min does not', () => {
    expect(
      evaluateFlight(arrival, { status: 'delayed', delayMinutes: 45 }, pickup, { timezone: TZ }),
    ).not.toBeNull();
    expect(
      evaluateFlight(arrival, { status: 'delayed', delayMinutes: 44 }, pickup, { timezone: TZ }),
    ).toBeNull();
  });
  it('no linked transfer → inform only', () => {
    const d = evaluateFlight(arrival, { status: 'delayed', delayMinutes: 90 }, null, { timezone: TZ })!;
    expect(d.actionStatus).toBe('none');
    expect(d.action.type).toBe('none');
  });
});

describe('flight_delayed (departure)', () => {
  it('keeps a 3 h buffer before the new departure', () => {
    const d = evaluateFlight(returnFlight, { status: 'delayed', delayMinutes: 120 }, toAirport, {
      timezone: TZ,
    })!;
    expect(d.actionStatus).toBe('auto_done');
    if (d.action.type !== 'retime_transfer') throw new Error();
    // pickup 10:00 + 120 = 12:00; latest = 16:00 − 3 h = 13:00 → 12:00
    expect(d.action.newStartAt.toISOString()).toBe(at('2026-12-30T12:00:00').toISOString());
  });
  it('caps the later pickup at new departure − 3 h', () => {
    const late = { ...toAirport, startAt: at('2026-12-30T10:30:00') };
    const d = evaluateFlight(returnFlight, { status: 'delayed', delayMinutes: 60 }, late, { timezone: TZ })!;
    if (d.action.type !== 'retime_transfer') throw new Error();
    // 10:30 + 60 = 11:30; latest = 15:00 − 3 h = 12:00 → 11:30
    expect(d.action.newStartAt.toISOString()).toBe(at('2026-12-30T11:30:00').toISOString());
    const tight = { ...toAirport, startAt: at('2026-12-30T11:30:00') };
    const d2 = evaluateFlight(returnFlight, { status: 'delayed', delayMinutes: 60 }, tight, {
      timezone: TZ,
    })!;
    if (d2.action.type !== 'retime_transfer') throw new Error();
    expect(d2.action.newStartAt.toISOString()).toBe(at('2026-12-30T12:00:00').toISOString());
  });
  it('never moves a pickup earlier', () => {
    const veryLate = { ...toAirport, startAt: at('2026-12-30T12:30:00') };
    const d = evaluateFlight(returnFlight, { status: 'delayed', delayMinutes: 50 }, veryLate, {
      timezone: TZ,
    })!;
    expect(d.action.type).toBe('none');
  });
});

describe('flight_cancelled', () => {
  it('→ SEV2 ticket for ops, human handles it', () => {
    const d = evaluateFlight(returnFlight, { status: 'cancelled', delayMinutes: 0 }, toAirport, {
      timezone: TZ,
    })!;
    expect(d).toMatchObject({
      kind: 'flight_cancelled',
      actionStatus: 'escalated',
      action: { type: 'ticket', severity: 'SEV2' },
    });
    expect(d.travellerMessage).toMatch(/options in 20 min/);
    expect(d.travellerMessage).toMatch(/room near the airport/);
  });
});

describe('driver_late', () => {
  const t = { ...pickup, atAirport: true };
  it('no check-in 15 min before a night airport pickup → SEV1 with plan B', () => {
    const now = new Date(pickup.startAt.getTime() - 15 * MIN);
    const d = evaluateDriver(t, { checkedIn: false, etaMinutes: null }, now, TZ)!;
    expect(d.kind).toBe('driver_late');
    expect(d.action).toEqual({ type: 'ticket', severity: 'SEV1' });
    expect(d.travellerMessage).toMatch(
      /If they're not here by 02:30, take an official taxi; we'll refund the fare/,
    );
  });
  it('daytime or not at an airport → SEV2', () => {
    const day = { ...t, startAt: at('2026-12-26T09:00:00') };
    const now = new Date(day.startAt.getTime() - 10 * MIN);
    expect(evaluateDriver(day, { checkedIn: false, etaMinutes: null }, now, TZ)!.action).toEqual({
      type: 'ticket',
      severity: 'SEV2',
    });
    const hotel = { ...t, atAirport: false };
    const n2 = new Date(hotel.startAt.getTime() - 10 * MIN);
    expect(evaluateDriver(hotel, { checkedIn: false, etaMinutes: null }, n2, TZ)!.action).toEqual({
      type: 'ticket',
      severity: 'SEV2',
    });
  });
  it('checked in but ETA > pickup + 15 → late; ETA within 15 → fine', () => {
    const now = new Date(pickup.startAt.getTime() - 5 * MIN);
    expect(evaluateDriver(t, { checkedIn: true, etaMinutes: 25 }, now, TZ)).not.toBeNull();
    expect(evaluateDriver(t, { checkedIn: true, etaMinutes: 15 }, now, TZ)).toBeNull();
  });
  it('checked in on time → nothing; too early to check → nothing', () => {
    const now = new Date(pickup.startAt.getTime() - 15 * MIN);
    expect(evaluateDriver(t, { checkedIn: true, etaMinutes: 5 }, now, TZ)).toBeNull();
    const early = new Date(pickup.startAt.getTime() - 16 * MIN);
    expect(evaluateDriver(t, { checkedIn: false, etaMinutes: null }, early, TZ)).toBeNull();
    expect(shouldCheckDriver(pickup.startAt, early)).toBe(false);
    expect(shouldCheckDriver(pickup.startAt, new Date(pickup.startAt.getTime() + 3 * 3600_000))).toBe(false);
  });
});

describe('rain_forecast', () => {
  const beach = { id: 'a1', title: 'Nusa Penida day trip', outdoor: true };
  it('≥ 70% on an outdoor activity → ask the traveller with a swap', () => {
    const d = evaluateRain(beach, 70, { title: 'Balinese spa' })!;
    expect(d).toMatchObject({
      kind: 'rain_forecast',
      actionStatus: 'needs_traveller',
      action: { type: 'offer_swap', bookingId: 'a1' },
    });
    expect(d.travellerMessage).toMatch(/Swap Nusa Penida day trip for Balinese spa\? No change fee\./);
  });
  it('69% or indoor → nothing', () => {
    expect(evaluateRain(beach, 69, null)).toBeNull();
    expect(evaluateRain({ ...beach, outdoor: false }, 95, null)).toBeNull();
  });
  it('checks from 18:00 trip-local', () => {
    expect(shouldCheckRain(at('2026-12-25T17:59:00'), TZ)).toBe(false);
    expect(shouldCheckRain(at('2026-12-25T18:00:00'), TZ)).toBe(true);
  });
});

describe('watch windows, SMS, disagreement, fixed-it, metric', () => {
  it('flights are watched within 48 h and real APIs only within 6 h', () => {
    const now = new Date(arrival.departAt.getTime() - 47 * 3600_000);
    expect(shouldWatchFlight(arrival, now)).toBe(true);
    expect(shouldWatchFlight(arrival, new Date(arrival.departAt.getTime() - 49 * 3600_000))).toBe(false);
    expect(shouldCallRealFlightApi(arrival, now)).toBe(false);
    expect(shouldCallRealFlightApi(arrival, new Date(arrival.departAt.getTime() - 5 * 3600_000))).toBe(true);
    expect(shouldWatchFlight(arrival, new Date(arrival.arriveAt.getTime() + 3 * 3600_000))).toBe(false);
  });
  it('SMS when the app has not been seen for > 10 min during the trip', () => {
    const now = new Date();
    expect(shouldSmsGuardian(new Date(now.getTime() - 11 * MIN), now, true)).toBe(true);
    expect(shouldSmsGuardian(new Date(now.getTime() - 9 * MIN), now, true)).toBe(false);
    expect(shouldSmsGuardian(null, now, true)).toBe(true);
    expect(shouldSmsGuardian(null, now, false)).toBe(false);
  });
  it('two sources disagreeing → do not act', () => {
    expect(
      sourcesDisagree({ status: 'delayed', delayMinutes: 130 }, { status: 'scheduled', delayMinutes: 0 }),
    ).toBe(true);
    expect(
      sourcesDisagree({ status: 'cancelled', delayMinutes: 0 }, { status: 'scheduled', delayMinutes: 0 }),
    ).toBe(true);
    expect(
      sourcesDisagree({ status: 'delayed', delayMinutes: 50 }, { status: 'delayed', delayMinutes: 60 }),
    ).toBe(false);
  });
  it('traveller already fixed it', () => {
    for (const s of [
      'We took a taxi',
      'found the driver, thanks',
      'driver aa gaya',
      'taxi le li',
      'got a grab',
    ]) {
      expect(travellerFixedIt(s)).toBe(true);
    }
    for (const s of ['driver nahi aaya', 'where is my taxi', 'is the driver coming?']) {
      expect(travellerFixedIt(s)).toBe(false);
    }
    expect(FIXED_IT_REPLY).toMatch(/refund the taxi/);
  });
  it('handled before contact = no traveller ticket within 30 min of detection', () => {
    const d = new Date('2026-12-24T00:00:00Z');
    expect(handledBeforeContact(d, null)).toBe(true);
    expect(handledBeforeContact(d, new Date(d.getTime() + 10 * MIN))).toBe(false);
    expect(handledBeforeContact(d, new Date(d.getTime() + 31 * MIN))).toBe(true);
  });
});
