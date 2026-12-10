import type { EditKind } from './enums';
import { formatINR } from './money';

/**
 * Booking-edit rules (BUILD_SPEC §9). Pure: callers pass everything the rule needs.
 * Small, low-risk changes are self-serve; supplier risk, flights or big money go to a human expert.
 */

export type EditDecisionMode = 'self_serve' | 'agent_led' | 'blocked';

export const AGENT_LED_KINDS: EditKind[] = [
  'change_hotel',
  'change_city_order',
  'change_flight',
  'add_traveller',
  'remove_traveller',
  'cancel_trip',
];
export const FREE_KINDS: EditKind[] = ['traveller_details', 'meal_preference', 'pickup_time'];
/** Self-serve changes above this difference go to an expert. */
export const SELF_SERVE_MAX_DIFF_PAISE = 25_000_00;
export const PICKUP_MAX_SHIFT_MS = 3 * 3600_000;
export const PICKUP_MIN_NOTICE_MS = 6 * 3600_000;
export const QUOTE_TTL_MS = 10 * 60_000;

/** Which booking types each kind applies to (null = trip-level, no booking needed). */
export const KIND_BOOKING_TYPES: Record<EditKind, string[] | null> = {
  traveller_details: null,
  meal_preference: ['hotel', 'flight'],
  pickup_time: ['transfer'],
  add_activity: null,
  room_upgrade: ['hotel'],
  extra_night: ['hotel'],
  cancel_activity: ['activity'],
  change_hotel: ['hotel'],
  change_city_order: null,
  change_flight: ['flight'],
  add_traveller: null,
  remove_traveller: null,
  cancel_trip: null,
};

export interface EditBooking {
  id: string;
  type: string;
  status?: string;
  startAt: Date | string;
  endAt?: Date | string | null;
  details?: Record<string, unknown>;
  freeCancelUntil?: Date | string | null;
}

export interface EditContext {
  now: Date;
  requesterRole: 'lead' | 'member' | 'staff';
  leadName?: string;
  /** The trip has an open SEV1/SEV2 ticket. */
  openUrgentTicket?: boolean;
  /** Any flight on the trip is ticketed (traveller_details). */
  flightsTicketed?: boolean;
  /** add_activity: free places left in the chosen slot. */
  slotsRemaining?: number;
  /** room_upgrade: what the supplier rule says. */
  supplierAvailable?: boolean;
  /** extra_night: the return flight was already changed (e.g. by Guardian or an earlier edit). */
  returnFlightChanged?: boolean;
  /** Price difference once quoted; > ₹25,000 sends a self-serve change to an expert. */
  diffPaise?: number;
}

export interface EditDecision {
  mode: EditDecisionMode;
  reasonCode: string;
  reasonText: string;
}

const d = (v: Date | string) => (v instanceof Date ? v : new Date(v));
const ok = (reasonCode = 'ok', reasonText = 'You can change this yourself.'): EditDecision => ({
  mode: 'self_serve',
  reasonCode,
  reasonText,
});
const agent = (reasonCode: string, reasonText: string): EditDecision => ({
  mode: 'agent_led',
  reasonCode,
  reasonText,
});
const blocked = (reasonCode: string, reasonText: string): EditDecision => ({
  mode: 'blocked',
  reasonCode,
  reasonText,
});

export function evaluateEdit(
  booking: EditBooking | null,
  kind: EditKind,
  payload: Record<string, unknown>,
  ctx: EditContext,
): EditDecision {
  if (ctx.requesterRole === 'member') {
    return blocked('lead_only', `Ask ${ctx.leadName ?? 'the trip lead'} (trip lead) to make this change.`);
  }
  const types = KIND_BOOKING_TYPES[kind];
  if (types) {
    if (!booking || !types.includes(booking.type))
      return blocked('not_applicable', 'This change does not apply to this booking.');
    if (booking.status === 'cancelled') return blocked('booking_cancelled', 'This booking is cancelled.');
    const end = booking.endAt ? d(booking.endAt) : d(booking.startAt);
    if (end.getTime() < ctx.now.getTime())
      return blocked('booking_past', 'This booking has already happened.');
  }
  if (AGENT_LED_KINDS.includes(kind))
    return agent('expert_kind', 'Our trip expert will handle this and send you a quote.');
  if (ctx.openUrgentTicket)
    return agent(
      'open_urgent_ticket',
      'While our team is helping with an urgent issue, your trip expert will handle changes.',
    );

  let decision: EditDecision;
  switch (kind) {
    case 'traveller_details':
      decision = ctx.flightsTicketed
        ? agent('flight_ticketed', 'Flights are already ticketed, so name changes go through our expert.')
        : ok();
      break;
    case 'meal_preference':
      decision = ok();
      break;
    case 'pickup_time': {
      const current = d(booking!.startAt).getTime();
      const next = payload.newStartAt ? d(String(payload.newStartAt)).getTime() : NaN;
      if (Number.isNaN(next)) return blocked('invalid_time', 'Please choose a new pickup time.');
      if (Math.abs(next - current) > PICKUP_MAX_SHIFT_MS)
        decision = agent('pickup_shift_too_big', 'Moving a pickup by more than 3 hours needs our expert.');
      else if (current - ctx.now.getTime() < PICKUP_MIN_NOTICE_MS)
        decision = agent(
          'pickup_too_soon',
          'The pickup is less than 6 hours away, so our team will arrange it with the driver.',
        );
      else decision = ok();
      break;
    }
    case 'add_activity':
      decision =
        (ctx.slotsRemaining ?? 0) > 0
          ? ok()
          : agent('no_slots', 'That slot is full. Our expert will find another time.');
      break;
    case 'room_upgrade':
      decision = ctx.supplierAvailable
        ? ok()
        : agent(
            'upgrade_unavailable',
            'The hotel has no upgrade available right now. Our expert will check other options.',
          );
      break;
    case 'extra_night':
      if (booking!.details?.isLastHotel !== true)
        decision = agent(
          'not_last_hotel',
          'Adding a night mid-trip shifts the rest of your plan, so our expert will handle it.',
        );
      else if (payload.changeReturnFlight === true || ctx.returnFlightChanged)
        decision = agent(
          'return_flight_changes',
          'This needs a new return flight, so our expert will handle it.',
        );
      else decision = ok();
      break;
    case 'cancel_activity': {
      const until = booking!.freeCancelUntil ? d(booking!.freeCancelUntil).getTime() : null;
      decision =
        until !== null && ctx.now.getTime() < until
          ? ok('free_cancel', 'You can cancel this for a full refund.')
          : agent(
              'past_free_cancel',
              'The free cancellation window has passed. Our expert will check with the supplier.',
            );
      break;
    }
    default:
      decision = agent('expert_kind', 'Our trip expert will handle this.');
  }
  if (
    decision.mode === 'self_serve' &&
    ctx.diffPaise !== undefined &&
    Math.abs(ctx.diffPaise) > SELF_SERVE_MAX_DIFF_PAISE
  ) {
    return agent(
      'amount_too_large',
      `Changes over ${formatINR(SELF_SERVE_MAX_DIFF_PAISE)} are handled by our expert.`,
    );
  }
  return decision;
}

export interface PriceInputs {
  /** Supplier rule price (per night for upgrades/extra nights, per person for activities). */
  rulePricePaise?: number | null;
  bookingPricePaise?: number;
  nights?: number;
  people?: number;
  /** Activity catalog price per person. */
  pricePaisePerPerson?: number;
  nightlyRatePaise?: number | null;
}

/** Difference the traveller pays (+) or gets back (−) for a self-serve change, in paise. */
export function editPriceDiff(kind: EditKind, p: PriceInputs): number {
  const nights = Math.max(1, Math.round(p.nights ?? 1));
  const people = Math.max(1, Math.round(p.people ?? 1));
  switch (kind) {
    case 'add_activity':
      return (p.pricePaisePerPerson ?? p.rulePricePaise ?? 0) * people;
    case 'room_upgrade':
      return (p.rulePricePaise ?? 0) * nights;
    case 'extra_night':
      return (p.rulePricePaise ?? p.nightlyRatePaise ?? 0) * nights;
    case 'cancel_activity':
      return -(p.bookingPricePaise ?? 0);
    default:
      return 0;
  }
}
