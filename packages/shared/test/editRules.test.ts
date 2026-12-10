import { describe, expect, it } from 'vitest';
import { editPriceDiff, evaluateEdit, type EditBooking, type EditContext } from '../src/editRules';

const now = new Date('2026-12-25T00:00:00Z');
const H = 3600_000;
const at = (h: number) => new Date(now.getTime() + h * H);
const lead: EditContext = { now, requesterRole: 'lead', leadName: 'Priya' };
const transfer: EditBooking = { id: 't', type: 'transfer', startAt: at(10) };
const hotel: EditBooking = {
  id: 'h',
  type: 'hotel',
  startAt: at(24),
  endAt: at(96),
  details: { isLastHotel: true },
};
const midHotel: EditBooking = { ...hotel, details: { isLastHotel: false } };
const activity: EditBooking = {
  id: 'a',
  type: 'activity',
  startAt: at(30),
  endAt: at(34),
  freeCancelUntil: at(5),
};
const mode = (
  b: EditBooking | null,
  k: Parameters<typeof evaluateEdit>[1],
  p = {},
  c: Partial<EditContext> = {},
) => evaluateEdit(b, k, p, { ...lead, ...c }).mode;

describe('who can edit', () => {
  it('non-lead members are blocked with the lead named', () => {
    const r = evaluateEdit(hotel, 'meal_preference', {}, { ...lead, requesterRole: 'member' });
    expect(r).toMatchObject({ mode: 'blocked', reasonCode: 'lead_only' });
    expect(r.reasonText).toBe('Ask Priya (trip lead) to make this change.');
  });
  it('staff can make changes', () =>
    expect(mode(hotel, 'meal_preference', {}, { requesterRole: 'staff' })).toBe('self_serve'));
});

describe('always agent-led kinds', () => {
  it.each([
    'change_hotel',
    'change_city_order',
    'change_flight',
    'add_traveller',
    'remove_traveller',
    'cancel_trip',
  ] as const)('%s', (k) => {
    const b =
      k === 'change_hotel'
        ? hotel
        : k === 'change_flight'
          ? { id: 'f', type: 'flight', startAt: at(48) }
          : null;
    expect(mode(b, k)).toBe('agent_led');
  });
});

describe('open SEV1/SEV2 ticket makes everything agent-led', () => {
  it('meal preference', () =>
    expect(mode(hotel, 'meal_preference', {}, { openUrgentTicket: true })).toBe('agent_led'));
  it('pickup time', () =>
    expect(mode(transfer, 'pickup_time', { newStartAt: at(11) }, { openUrgentTicket: true })).toBe(
      'agent_led',
    ));
});

describe('traveller_details', () => {
  it('self-serve before ticketing', () =>
    expect(mode(null, 'traveller_details', {}, { flightsTicketed: false })).toBe('self_serve'));
  it('agent-led once ticketed', () =>
    expect(mode(null, 'traveller_details', {}, { flightsTicketed: true })).toBe('agent_led'));
});

describe('meal_preference', () => {
  it('always self-serve on a hotel', () => expect(mode(hotel, 'meal_preference')).toBe('self_serve'));
  it('not applicable to an activity', () => expect(mode(activity, 'meal_preference')).toBe('blocked'));
});

describe('pickup_time boundaries', () => {
  it('+3 h exactly is allowed', () =>
    expect(mode(transfer, 'pickup_time', { newStartAt: at(13) })).toBe('self_serve'));
  it('−3 h exactly is allowed', () =>
    expect(mode(transfer, 'pickup_time', { newStartAt: at(7) })).toBe('self_serve'));
  it('+3 h 1 min goes to an expert', () =>
    expect(mode(transfer, 'pickup_time', { newStartAt: new Date(at(13).getTime() + 60_000) })).toBe(
      'agent_led',
    ));
  it('exactly 6 h notice is allowed', () =>
    expect(mode({ ...transfer, startAt: at(6) }, 'pickup_time', { newStartAt: at(7) })).toBe('self_serve'));
  it('5 h 59 min notice goes to an expert', () => {
    const b = { ...transfer, startAt: new Date(at(6).getTime() - 60_000) };
    expect(evaluateEdit(b, 'pickup_time', { newStartAt: at(7) }, lead).reasonCode).toBe('pickup_too_soon');
  });
  it('missing time is blocked', () => expect(mode(transfer, 'pickup_time', {})).toBe('blocked'));
  it('only for transfers', () => expect(mode(hotel, 'pickup_time', { newStartAt: at(25) })).toBe('blocked'));
});

describe('add_activity', () => {
  it('free slot → self-serve', () =>
    expect(mode(null, 'add_activity', {}, { slotsRemaining: 1 })).toBe('self_serve'));
  it('full slot → expert', () =>
    expect(mode(null, 'add_activity', {}, { slotsRemaining: 0 })).toBe('agent_led'));
});

describe('room_upgrade', () => {
  it('supplier available → self-serve', () =>
    expect(mode(hotel, 'room_upgrade', {}, { supplierAvailable: true })).toBe('self_serve'));
  it('supplier unavailable → expert', () =>
    expect(mode(hotel, 'room_upgrade', {}, { supplierAvailable: false })).toBe('agent_led'));
});

describe('extra_night', () => {
  it('last hotel, flight unchanged → self-serve', () =>
    expect(mode(hotel, 'extra_night')).toBe('self_serve'));
  it('not the last hotel → expert', () => expect(mode(midHotel, 'extra_night')).toBe('agent_led'));
  it('needs a new return flight → expert', () =>
    expect(mode(hotel, 'extra_night', { changeReturnFlight: true })).toBe('agent_led'));
  it('return flight already changed → expert', () =>
    expect(mode(hotel, 'extra_night', {}, { returnFlightChanged: true })).toBe('agent_led'));
});

describe('cancel_activity', () => {
  it('before free-cancel deadline → self-serve', () =>
    expect(mode(activity, 'cancel_activity')).toBe('self_serve'));
  it('exactly at the deadline → expert', () =>
    expect(mode(activity, 'cancel_activity', {}, { now: at(5) })).toBe('agent_led'));
  it('no free-cancel date → expert', () =>
    expect(mode({ ...activity, freeCancelUntil: null }, 'cancel_activity')).toBe('agent_led'));
});

describe('money limit', () => {
  it('₹25,000 exactly is self-serve', () =>
    expect(mode(hotel, 'extra_night', {}, { diffPaise: 25_000_00 })).toBe('self_serve'));
  it('₹25,001 goes to an expert', () =>
    expect(mode(hotel, 'extra_night', {}, { diffPaise: 25_001_00 })).toBe('agent_led'));
  it('large refunds also go to an expert', () =>
    expect(mode(activity, 'cancel_activity', {}, { diffPaise: -30_000_00 })).toBe('agent_led'));
});

describe('past or cancelled bookings', () => {
  it('past booking blocked', () =>
    expect(mode({ ...hotel, startAt: at(-100), endAt: at(-1) }, 'meal_preference')).toBe('blocked'));
  it('cancelled booking blocked', () =>
    expect(mode({ ...hotel, status: 'cancelled' }, 'meal_preference')).toBe('blocked'));
});

describe('editPriceDiff', () => {
  it('activity = price × people', () =>
    expect(editPriceDiff('add_activity', { pricePaisePerPerson: 3200_00, people: 4 })).toBe(12800_00));
  it('upgrade = diff × nights', () =>
    expect(editPriceDiff('room_upgrade', { rulePricePaise: 6500_00, nights: 3 })).toBe(19500_00));
  it('extra night = nightly rate', () =>
    expect(editPriceDiff('extra_night', { rulePricePaise: 14000_00 })).toBe(14000_00));
  it('extra night falls back to the booking nightly rate', () =>
    expect(editPriceDiff('extra_night', { nightlyRatePaise: 14000_00, nights: 2 })).toBe(28000_00));
  it('cancel = refund', () =>
    expect(editPriceDiff('cancel_activity', { bookingPricePaise: 3500_00 })).toBe(-3500_00));
  it('free kinds', () => expect(editPriceDiff('pickup_time', {})).toBe(0));
});
