/**
 * Avni Guardian rules (BUILD_SPEC §11). Pure: callers pass in bookings, statuses and "now".
 * Trust rules: auto-act only on free, reversible changes; anything costing money asks first;
 * never say "done" until the adapter confirms (the caller sends messages only after applying).
 */
import type { GuardianActionStatus, GuardianKind, Severity } from './enums';
import { formatTripTime, isWithinLocalHours, localHour } from './time';

export const FLIGHT_DELAY_THRESHOLD_MIN = 45;
export const ARRIVAL_PICKUP_BUFFER_MIN = 30;
export const DEPARTURE_AIRPORT_BUFFER_MIN = 180;
export const DRIVER_CHECKIN_LEAD_MIN = 15;
export const DRIVER_LATE_MIN = 15;
export const RAIN_THRESHOLD_PCT = 70;
export const RAIN_CHECK_LOCAL_HOUR = 18;
export const FLIGHT_WATCH_HOURS = 48;
/** Real flight APIs (free quota): only call for flights within this window. */
export const FLIGHT_REAL_API_HOURS = 6;
export const HEARTBEAT_STALE_MIN = 10;

const MIN = 60_000;

export interface GuardianDecision {
  kind: GuardianKind;
  actionStatus: GuardianActionStatus;
  /** What Guardian will do (applied by the caller). */
  action:
    | { type: 'retime_transfer'; transferId: string; newStartAt: Date; previousStartAt: Date }
    | { type: 'ticket'; severity: Severity }
    | { type: 'offer_swap'; bookingId: string }
    | { type: 'none' };
  /** Short line for the timeline ("by Avni Guardian"). */
  actionTaken: string | null;
  /** The message to the traveller (push / alert / chat). */
  travellerMessage: string;
  whatHappened: string;
  whatYouDo: string | null;
}

export interface FlightInfo {
  id: string;
  flightNo: string;
  direction: 'outbound' | 'return' | string;
  departAt: Date;
  arriveAt: Date | null;
}
export interface TransferInfo {
  id: string;
  startAt: Date;
  title: string;
}
export interface FlightStatusInfo {
  status: string;
  delayMinutes: number;
}

const fmtDelay = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m} min`;
};

/** Is a flight in Guardian's watch window (departs within 48 h and hasn't landed yet)? */
export function shouldWatchFlight(f: FlightInfo, now: Date, hours = FLIGHT_WATCH_HOURS): boolean {
  const end = (f.arriveAt ?? f.departAt).getTime() + 2 * 3600_000;
  return f.departAt.getTime() - now.getTime() <= hours * 3600_000 && now.getTime() <= end;
}

/** Only spend real-API quota on flights within 6 h of departure. */
export function shouldCallRealFlightApi(f: FlightInfo, now: Date): boolean {
  return shouldWatchFlight(f, now, FLIGHT_REAL_API_HOURS);
}

/**
 * Flight status → decision. Arrival delay ≥ 45 min with a linked transfer: move the pickup to the new
 * arrival + 30 min (auto). Departure delay ≥ 45 min: move the hotel→airport pickup later, keeping a
 * 3 h buffer (auto). Cancelled: SEV2 for ops (human). Otherwise null.
 */
export function evaluateFlight(
  f: FlightInfo,
  s: FlightStatusInfo,
  transfer: TransferInfo | null,
  ctx: { timezone: string; hotelName?: string | null },
): GuardianDecision | null {
  if (s.status === 'cancelled') {
    return {
      kind: 'flight_cancelled',
      actionStatus: 'escalated',
      action: { type: 'ticket', severity: 'SEV2' },
      actionTaken: 'Our team is rebooking you and holding a room near the airport.',
      travellerMessage: `Flight ${f.flightNo} was cancelled. Our team is rebooking you; options in 20 min. A room near the airport is being held.`,
      whatHappened: `${f.flightNo} was cancelled by the airline.`,
      whatYouDo: 'Stay near your phone. We will send you options within 20 minutes.',
    };
  }
  if (s.delayMinutes < FLIGHT_DELAY_THRESHOLD_MIN) return null;
  const delay = fmtDelay(s.delayMinutes);
  if (f.direction !== 'return') {
    const newArrival = new Date((f.arriveAt ?? f.departAt).getTime() + s.delayMinutes * MIN);
    if (!transfer) {
      return {
        kind: 'flight_delayed',
        actionStatus: 'none',
        action: { type: 'none' },
        actionTaken: null,
        travellerMessage: `Your flight ${f.flightNo} is ${delay} late. Nothing else on your plan is affected.`,
        whatHappened: `${f.flightNo} is running ${delay} late.`,
        whatYouDo: null,
      };
    }
    const newStartAt = new Date(newArrival.getTime() + ARRIVAL_PICKUP_BUFFER_MIN * MIN);
    const time = formatTripTime(newStartAt, ctx.timezone);
    const hotel = ctx.hotelName ?? 'your hotel';
    return {
      kind: 'flight_delayed',
      actionStatus: 'auto_done',
      action: {
        type: 'retime_transfer',
        transferId: transfer.id,
        newStartAt,
        previousStartAt: transfer.startAt,
      },
      actionTaken: `Moved your pickup to ${time} and told the driver and ${hotel}.`,
      travellerMessage: `Your flight is ${delay} late. I've moved your pickup to ${time} and told ${hotel}. Nothing to do.`,
      whatHappened: `${f.flightNo} is running ${delay} late. It now lands around ${formatTripTime(newArrival, ctx.timezone)}.`,
      whatYouDo: null,
    };
  }
  // Departure (return) flight: later hotel pickup, still 3 h before the new departure.
  const newDepart = new Date(f.departAt.getTime() + s.delayMinutes * MIN);
  if (!transfer) {
    return {
      kind: 'flight_delayed',
      actionStatus: 'none',
      action: { type: 'none' },
      actionTaken: null,
      travellerMessage: `Your flight ${f.flightNo} is ${delay} late. It now leaves at ${formatTripTime(newDepart, ctx.timezone)}.`,
      whatHappened: `${f.flightNo} is running ${delay} late.`,
      whatYouDo: null,
    };
  }
  const latest = newDepart.getTime() - DEPARTURE_AIRPORT_BUFFER_MIN * MIN;
  const shifted = transfer.startAt.getTime() + s.delayMinutes * MIN;
  const newStartAt = new Date(Math.min(shifted, latest));
  if (newStartAt.getTime() <= transfer.startAt.getTime()) {
    return {
      kind: 'flight_delayed',
      actionStatus: 'none',
      action: { type: 'none' },
      actionTaken: null,
      travellerMessage: `Your flight ${f.flightNo} is ${delay} late. Keep your pickup time; you'll have extra time at the airport.`,
      whatHappened: `${f.flightNo} is running ${delay} late.`,
      whatYouDo: null,
    };
  }
  const time = formatTripTime(newStartAt, ctx.timezone);
  return {
    kind: 'flight_delayed',
    actionStatus: 'auto_done',
    action: {
      type: 'retime_transfer',
      transferId: transfer.id,
      newStartAt,
      previousStartAt: transfer.startAt,
    },
    actionTaken: `Moved your airport pickup to ${time} (still 3 hours before your flight) and told the driver.`,
    travellerMessage: `Your flight home is ${delay} late. I've moved your airport pickup to ${time}, still 3 hours before take-off. Enjoy the extra time.`,
    whatHappened: `${f.flightNo} now leaves at ${formatTripTime(newDepart, ctx.timezone)}.`,
    whatYouDo: null,
  };
}

/** Is it time to check the driver (from 15 min before pickup until 2 h after)? */
export function shouldCheckDriver(pickupAt: Date, now: Date): boolean {
  const d = pickupAt.getTime() - now.getTime();
  return d <= DRIVER_CHECKIN_LEAD_MIN * MIN && d >= -2 * 3600_000;
}

/**
 * Driver: no check-in 15 min before pickup, or ETA more than 15 min past pickup → escalate
 * (SEV1 at night 22:00–06:00 at an airport, else SEV2) with a plan B the traveller can use now.
 */
export function evaluateDriver(
  t: TransferInfo & { atAirport: boolean },
  d: { checkedIn: boolean; etaMinutes: number | null },
  now: Date,
  timezone: string,
): GuardianDecision | null {
  if (!shouldCheckDriver(t.startAt, now)) return null;
  const etaAt = d.etaMinutes != null ? now.getTime() + d.etaMinutes * MIN : null;
  const late =
    (!d.checkedIn && t.startAt.getTime() - now.getTime() <= DRIVER_CHECKIN_LEAD_MIN * MIN) ||
    (etaAt != null && etaAt > t.startAt.getTime() + DRIVER_LATE_MIN * MIN);
  if (!late) return null;
  const night = isWithinLocalHours(t.startAt, timezone, 22, 6);
  const severity: Severity = night && t.atAirport ? 'SEV1' : 'SEV2';
  const planB = formatTripTime(new Date(t.startAt.getTime() + 20 * MIN), timezone);
  return {
    kind: 'driver_late',
    actionStatus: 'escalated',
    action: { type: 'ticket', severity },
    actionTaken: 'Our team is calling the driver now.',
    travellerMessage: `Your driver hasn't checked in yet. Our team is calling them now. If they're not here by ${planB}, take an official taxi; we'll refund the fare.`,
    whatHappened: d.checkedIn
      ? `Your driver is running about ${d.etaMinutes} min away.`
      : "Your driver hasn't checked in for your pickup.",
    whatYouDo: `Wait at the meeting point. If nobody is there by ${planB}, take an official taxi and keep the receipt.`,
  };
}

/** Rain check runs from 18:00 trip-local for tomorrow's outdoor activities. */
export function shouldCheckRain(now: Date, timezone: string): boolean {
  return localHour(now, timezone) >= RAIN_CHECK_LOCAL_HOUR;
}

export function evaluateRain(
  a: { id: string; title: string; outdoor: boolean },
  rainProbabilityPct: number,
  swap: { title: string } | null,
): GuardianDecision | null {
  if (!a.outdoor || rainProbabilityPct < RAIN_THRESHOLD_PCT) return null;
  const offer = swap
    ? `Swap ${a.title} for ${swap.title}? No change fee.`
    : `Want me to look at moving ${a.title} to another day? No change fee.`;
  return {
    kind: 'rain_forecast',
    actionStatus: 'needs_traveller',
    action: { type: 'offer_swap', bookingId: a.id },
    actionTaken: null,
    travellerMessage: `Rain likely tomorrow (${rainProbabilityPct}%). ${offer}`,
    whatHappened: `The forecast shows a ${rainProbabilityPct}% chance of rain during ${a.title}.`,
    whatYouDo: swap
      ? `Tap to swap to ${swap.title}, or keep your plan.`
      : 'Tell Avni if you want to change it.',
  };
}

/** Two sources disagree (real mode): don't act; ops confirms (SEV3). */
export function sourcesDisagree(a: FlightStatusInfo, b: FlightStatusInfo): boolean {
  if ((a.status === 'cancelled') !== (b.status === 'cancelled')) return true;
  return Math.abs(a.delayMinutes - b.delayMinutes) >= FLIGHT_DELAY_THRESHOLD_MIN;
}

const FIXED_IT = [
  /\b(took|taking|got|get|got into|in) an? (taxi|cab|grab|gojek|uber)\b/i,
  /\b(found|met|got) (the|our|my) driver\b/i,
  /\bdriver (is )?(here|came|arrived|has arrived|aa gaya|mil gaya)\b/i,
  /\b(taxi|cab) (le li|kar li|mil gayi)\b/i,
  /\bwe('| a)re on (our|the) way\b/i,
];
/** "Took a taxi" / "found the driver": cancel pending actions and open a refund check. */
export function travellerFixedIt(text: string): boolean {
  return FIXED_IT.some((r) => r.test(text));
}
export const FIXED_IT_REPLY =
  "Glad you're on your way. Send a photo of the receipt and we'll refund the taxi.";

/** Also send the summary by SMS when the app hasn't been seen for > 10 min during the trip. */
export function shouldSmsGuardian(lastSeenAt: Date | null, now: Date, inTrip: boolean): boolean {
  if (!inTrip) return false;
  return !lastSeenAt || now.getTime() - lastSeenAt.getTime() > HEARTBEAT_STALE_MIN * MIN;
}

/** Disruptions handled before the traveller contacted support (§11 metric). */
export function handledBeforeContact(detectedAt: Date, travellerTicketAt: Date | null): boolean {
  return (
    !travellerTicketAt ||
    travellerTicketAt.getTime() - detectedAt.getTime() > 30 * MIN ||
    travellerTicketAt < detectedAt
  );
}
