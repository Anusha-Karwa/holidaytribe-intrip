import { and, eq, inArray, ne } from 'drizzle-orm';
import {
  addonCatalog,
  bookings,
  edits,
  supplierPriceRules,
  tickets,
  tripMembers,
  trips,
  type Db,
} from '@ht/db';
import {
  EDIT_KINDS,
  QUOTE_TTL_MS,
  editPriceDiff,
  evaluateEdit,
  formatINR,
  type EditContext,
  type EditDecision,
  type EditKind,
} from '@ht/shared';
import { adapters } from '../adapters';
import { badRequest, notFound } from '../http';
import { track } from './analytics';
import { createTicket } from './tickets';
import { tripNow } from './trips';

type Trip = typeof trips.$inferSelect;
type Booking = typeof bookings.$inferSelect;
type Member = typeof tripMembers.$inferSelect;
export type Edit = typeof edits.$inferSelect;

export const EDIT_LABELS: Record<EditKind, string> = {
  traveller_details: 'Traveller details',
  meal_preference: 'Meal preference',
  pickup_time: 'Pickup time',
  add_activity: 'Add an activity',
  room_upgrade: 'Room upgrade',
  extra_night: 'Extra night',
  cancel_activity: 'Cancel activity',
  change_hotel: 'Change hotel',
  change_city_order: 'Change city order',
  change_flight: 'Change flight',
  add_traveller: 'Add a traveller',
  remove_traveller: 'Remove a traveller',
  cancel_trip: 'Cancel trip',
};

export interface EditRequester {
  profileId: string;
  member: Member | null;
  staff: boolean;
}

export async function loadBooking(
  db: Db,
  tripId: string,
  bookingId: string | null | undefined,
): Promise<Booking | null> {
  if (!bookingId) return null;
  if (!/^[0-9a-f-]{36}$/i.test(bookingId)) throw notFound('Booking not found.');
  const [b] = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, bookingId), eq(bookings.tripId, tripId)))
    .limit(1);
  if (!b) throw notFound('Booking not found.');
  return b;
}

/** Everything evaluateEdit needs, from the database. */
export async function editContext(
  db: Db,
  trip: Trip,
  who: EditRequester,
  booking: Booking | null,
  kind: EditKind,
  payload: Record<string, unknown>,
): Promise<EditContext> {
  const now = await tripNow(db, trip.id);
  const [lead] = await db
    .select({ name: tripMembers.name })
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, trip.id), eq(tripMembers.role, 'lead')))
    .limit(1);
  const urgent = await db
    .select({ id: tickets.id })
    .from(tickets)
    .where(
      and(
        eq(tickets.tripId, trip.id),
        ne(tickets.status, 'resolved'),
        inArray(tickets.severity, ['SEV1', 'SEV2']),
      ),
    )
    .limit(1);
  const flights = await db
    .select({ details: bookings.details })
    .from(bookings)
    .where(and(eq(bookings.tripId, trip.id), eq(bookings.type, 'flight')));
  const ctx: EditContext = {
    now,
    requesterRole: who.staff ? 'staff' : who.member?.role === 'lead' ? 'lead' : 'member',
    leadName: lead?.name.split(' ')[0],
    openUrgentTicket: urgent.length > 0,
    flightsTicketed: flights.some((f) => f.details.ticketed === true),
    returnFlightChanged: flights.some((f) => f.details.direction === 'return' && f.details.changed === true),
  };
  if (kind === 'add_activity' && payload.addonId) {
    const [a] = await db
      .select()
      .from(addonCatalog)
      .where(eq(addonCatalog.id, String(payload.addonId)))
      .limit(1);
    ctx.slotsRemaining = a?.availableSlots.remainingPerSlot ?? 0;
  }
  if (booking && kind === 'room_upgrade') {
    const q = await adapters().suppliers.quote({ bookingId: booking.id, kind, payload });
    ctx.supplierAvailable = q.available;
  }
  return ctx;
}

export async function evaluate(
  db: Db,
  trip: Trip,
  who: EditRequester,
  bookingId: string | null | undefined,
  kind: EditKind,
  payload: Record<string, unknown>,
) {
  const booking = await loadBooking(db, trip.id, bookingId);
  const ctx = await editContext(db, trip, who, booking, kind, payload);
  return { booking, decision: evaluateEdit(booking, kind, payload, ctx), ctx };
}

/** Which changes are possible for a booking (disabled ones carry the reason). */
export async function allowedEdits(db: Db, trip: Trip, who: EditRequester, bookingId: string) {
  const booking = await loadBooking(db, trip.id, bookingId);
  const out: { kind: EditKind; label: string; decision: EditDecision }[] = [];
  for (const kind of EDIT_KINDS) {
    const ctx = await editContext(db, trip, who, booking, kind, {});
    const decision = evaluateEdit(
      booking,
      kind,
      kind === 'pickup_time' ? { newStartAt: booking?.startAt } : {},
      ctx,
    );
    if (decision.reasonCode === 'not_applicable') continue;
    if (
      [
        'traveller_details',
        'add_activity',
        'change_city_order',
        'add_traveller',
        'remove_traveller',
        'cancel_trip',
      ].includes(kind)
    )
      continue; // trip-level
    out.push({ kind, label: EDIT_LABELS[kind], decision });
  }
  return out;
}

export async function priceFor(
  db: Db,
  trip: Trip,
  booking: Booking | null,
  kind: EditKind,
  payload: Record<string, unknown>,
) {
  const people =
    Number(payload.people) ||
    (await db.select({ id: tripMembers.id }).from(tripMembers).where(eq(tripMembers.tripId, trip.id))).length;
  let rulePricePaise: number | null = null;
  let label: string | undefined;
  let available = true;
  let pricePaisePerPerson: number | undefined;
  let swapCreditPaise = 0;
  let item = EDIT_LABELS[kind];
  if (booking) {
    const [rule] = await db
      .select()
      .from(supplierPriceRules)
      .where(and(eq(supplierPriceRules.bookingId, booking.id), eq(supplierPriceRules.kind, kind)))
      .limit(1);
    if (rule) {
      const q = await adapters().suppliers.quote({ bookingId: booking.id, kind, payload, people });
      rulePricePaise = q.pricePaise;
      label = q.label;
      available = q.available;
    }
    item = `${label ?? EDIT_LABELS[kind]} · ${booking.title}`;
  }
  if (kind === 'add_activity') {
    const [a] = await db
      .select()
      .from(addonCatalog)
      .where(eq(addonCatalog.id, String(payload.addonId ?? '')))
      .limit(1);
    if (!a) throw badRequest('Choose an activity to add.');
    pricePaisePerPerson = a.pricePaisePerPerson;
    item = `${a.title} · ${people} ${people === 1 ? 'person' : 'people'}`;
    if (payload.swapFor) {
      // Guardian rain swap: the outdoor activity is cancelled and its price credited (no change fee).
      const swapped = await loadBooking(db, trip.id, String(payload.swapFor));
      if (swapped) {
        swapCreditPaise = swapped.pricePaise;
        item = `${a.title} instead of ${swapped.title} · ${people} ${people === 1 ? 'person' : 'people'}`;
      }
    }
  }
  const details = (booking?.details ?? {}) as { nights?: number; nightlyRatePaise?: number };
  const nights = kind === 'room_upgrade' ? Number(details.nights ?? 1) : Number(payload.nights ?? 1);
  const diffPaise =
    editPriceDiff(kind, {
      rulePricePaise,
      bookingPricePaise: booking?.pricePaise ?? 0,
      nights,
      people,
      pricePaisePerPerson,
      nightlyRatePaise: details.nightlyRatePaise ?? null,
    }) - swapCreditPaise;
  return { diffPaise, item, available, people, nights };
}

export interface QuoteResult {
  edit: Edit;
  decision: EditDecision;
  item: string;
  ticketId?: string | null;
}

/**
 * Quote a change. Self-serve → supplier price, edit `quoted` (expires in 10 min).
 * Agent-led → edit row + SEV3 "Edit request" ticket; the expert sends the quote from the console.
 * Avni and the app both come through here; neither applies anything (only pay/confirm does).
 */
export async function quote(
  db: Db,
  trip: Trip,
  who: EditRequester,
  bookingId: string | null | undefined,
  kind: EditKind,
  payload: Record<string, unknown>,
): Promise<QuoteResult> {
  const { booking, decision: first, ctx } = await evaluate(db, trip, who, bookingId, kind, payload);
  if (first.mode === 'blocked')
    return { edit: null as unknown as Edit, decision: first, item: EDIT_LABELS[kind] };
  let decision = first;
  let priced: Awaited<ReturnType<typeof priceFor>> | null = null;
  if (decision.mode === 'self_serve') {
    priced = await priceFor(db, trip, booking, kind, payload);
    decision = evaluateEdit(booking, kind, payload, { ...ctx, diffPaise: priced.diffPaise });
  }
  const oldPrice = kind === 'add_activity' ? 0 : (booking?.pricePaise ?? 0);
  if (decision.mode === 'self_serve' && priced) {
    const [edit] = await db
      .insert(edits)
      .values({
        tripId: trip.id,
        bookingId: booking?.id ?? null,
        requestedBy: who.profileId,
        kind,
        mode: 'self_serve',
        payload: { ...payload, people: priced.people, nights: priced.nights, item: priced.item },
        oldPricePaise: oldPrice,
        newPricePaise: oldPrice + priced.diffPaise,
        diffPaise: priced.diffPaise,
        status: 'quoted',
        quoteExpiresAt: new Date(Date.now() + QUOTE_TTL_MS), // real time: a price hold
      })
      .returning();
    await track(
      db,
      'edit_quoted',
      { kind, diffPaise: priced.diffPaise },
      { profileId: who.profileId, tripId: trip.id },
    );
    return { edit: edit!, decision, item: priced.item };
  }
  // Agent-led: edit request + SEV3 ticket for the trip expert.
  const item = booking ? `${EDIT_LABELS[kind]} · ${booking.title}` : EDIT_LABELS[kind];
  const { ticket } = await createTicket(db, {
    trip,
    profileId: who.profileId,
    severity: 'SEV3',
    topic: 'change',
    channel: 'app',
    text: `Edit request: ${item}${payload.notes ? ` — ${String(payload.notes)}` : ''}`,
    bookingId: booking?.id ?? null,
    needsHuman: true,
    firstSender: 'system',
    aiSummary: `Traveller asked for "${item}". Rule: ${decision.reasonText}${priced ? ` Indicative difference ${formatINR(priced.diffPaise)}.` : ''}`,
  });
  const [edit] = await db
    .insert(edits)
    .values({
      tripId: trip.id,
      bookingId: booking?.id ?? null,
      requestedBy: who.profileId,
      kind,
      mode: 'agent_led',
      payload: { ...payload, item },
      oldPricePaise: oldPrice,
      status: 'draft',
      reason: decision.reasonCode,
      ticketId: ticket.id,
    })
    .returning();
  await track(
    db,
    'edit_requested',
    { kind, mode: 'agent_led' },
    { profileId: who.profileId, tripId: trip.id },
  );
  return { edit: edit!, decision, item, ticketId: ticket.id };
}
