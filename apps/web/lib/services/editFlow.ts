import { desc, eq, sql } from 'drizzle-orm';
import { addonCatalog, bookings, edits, messages, profiles, tickets, trips, type Db } from '@ht/db';
import {
  addDaysToDateString,
  formatINR,
  formatINRDiff,
  formatTripTime,
  QUOTE_TTL_MS,
  zonedToUtc,
  type UiCard,
} from '@ht/shared';
import { adapters } from '../adapters';
import { badRequest, HttpError, notFound } from '../http';
import { track } from './analytics';
import { EDIT_LABELS, loadBooking, priceFor, type Edit } from './edits';
import { createTicket } from './tickets';

type Trip = typeof trips.$inferSelect;
type Booking = typeof bookings.$inferSelect;

export async function loadEdit(db: Db, id: string): Promise<Edit> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('Change not found.');
  const [e] = await db.select().from(edits).where(eq(edits.id, id)).limit(1);
  if (!e) throw notFound('Change not found.');
  return e;
}

/** The Price Card the app (and Avni) show for an edit. */
export async function priceCard(db: Db, e: Edit): Promise<Extract<UiCard, { type: 'price_card' }>> {
  const b = e.bookingId ? await loadBooking(db, e.tripId, e.bookingId) : null;
  return {
    type: 'price_card',
    editId: e.id,
    item: String(e.payload.item ?? EDIT_LABELS[e.kind]),
    oldPricePaise: e.oldPricePaise ?? 0,
    newPricePaise: e.newPricePaise ?? e.oldPricePaise ?? 0,
    diffPaise: e.diffPaise ?? 0,
    expiresAt: e.quoteExpiresAt?.toISOString() ?? null,
    // An expert quote describes a new arrangement: show its note, not the old booking's inclusions.
    inclusions: e.mode === 'agent_led' ? [] : (b?.inclusions ?? []),
    terms:
      (e.payload.note as string | undefined) ??
      (e.mode === 'agent_led' ? null : (b?.cancellationTerms ?? null)),
  };
}

export async function editView(db: Db, e: Edit) {
  const [booking] = e.bookingId
    ? await db
        .select({
          id: bookings.id,
          title: bookings.title,
          supplierName: bookings.supplierName,
          startAt: bookings.startAt,
        })
        .from(bookings)
        .where(eq(bookings.id, e.bookingId))
        .limit(1)
    : [];
  const quoted = e.diffPaise != null && e.newPricePaise != null;
  return {
    edit: {
      id: e.id,
      tripId: e.tripId,
      bookingId: e.bookingId,
      kind: e.kind,
      mode: e.mode,
      status: e.status,
      oldPricePaise: e.oldPricePaise,
      newPricePaise: e.newPricePaise,
      diffPaise: e.diffPaise,
      quoteExpiresAt: e.quoteExpiresAt,
      reason: e.reason,
      ticketId: e.ticketId,
      item: String(e.payload.item ?? EDIT_LABELS[e.kind]),
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
    },
    booking: booking ?? null,
    card: quoted ? await priceCard(db, e) : null,
  };
}

async function setStatus(db: Db, id: string, status: Edit['status'], extra: Partial<Edit> = {}) {
  const [e] = await db
    .update(edits)
    .set({ status, ...extra, updatedAt: new Date() })
    .where(eq(edits.id, id))
    .returning();
  return e!;
}

const PAYABLE: Edit['status'][] = ['quoted', 'awaiting_payment', 'expired'];

export interface RequoteResult {
  changed: boolean;
  previousNewPricePaise: number | null;
  edit: Edit;
  order: Awaited<ReturnType<ReturnType<typeof adapters>['payments']['createOrder']>> | null;
}

/**
 * Re-quote right before payment (§9). Self-serve: fresh supplier price; if it moved, the edit is updated
 * and the app must show "The price changed from ₹X to ₹Y" and ask again. Expert quotes can only expire.
 * When unchanged and money is due, a payment order is created (`awaiting_payment`).
 */
export async function requote(db: Db, trip: Trip, e: Edit): Promise<RequoteResult> {
  if (!PAYABLE.includes(e.status)) {
    throw new HttpError(409, 'edit_not_payable', `This change is ${e.status.replace(/_/g, ' ')}.`);
  }
  // Price holds are real-world durations (not the demo trip clock).
  const now = new Date();
  const expired = !e.quoteExpiresAt || e.quoteExpiresAt.getTime() < now.getTime();
  if (e.mode === 'agent_led') {
    if (expired) {
      await setStatus(db, e.id, 'expired');
      throw new HttpError(
        410,
        'quote_expired',
        'This price has expired. Ask your trip expert for a fresh quote.',
      );
    }
  } else {
    const booking = e.bookingId ? await loadBooking(db, trip.id, e.bookingId) : null;
    const priced = await priceFor(db, trip, booking, e.kind, e.payload);
    if (!priced.available) {
      await setStatus(db, e.id, 'rejected', { reason: 'unavailable' });
      throw new HttpError(409, 'unavailable', 'Sorry, this is no longer available.');
    }
    const oldPrice = e.oldPricePaise ?? 0;
    const freshExpiry = new Date(now.getTime() + QUOTE_TTL_MS);
    if (priced.diffPaise !== e.diffPaise) {
      const updated = await setStatus(db, e.id, 'quoted', {
        diffPaise: priced.diffPaise,
        newPricePaise: oldPrice + priced.diffPaise,
        quoteExpiresAt: freshExpiry,
      });
      await track(
        db,
        'edit_price_changed',
        { kind: e.kind, from: e.diffPaise, to: priced.diffPaise },
        { tripId: trip.id },
      );
      return { changed: true, previousNewPricePaise: e.newPricePaise, edit: updated, order: null };
    }
    if (expired) e = await setStatus(db, e.id, 'quoted', { quoteExpiresAt: freshExpiry });
  }
  if ((e.diffPaise ?? 0) > 0) {
    const order = await adapters().payments.createOrder(e.diffPaise!, `edit:${e.id}`);
    const updated = await setStatus(db, e.id, 'awaiting_payment', { paymentRef: order.id });
    return { changed: false, previousNewPricePaise: null, edit: updated, order };
  }
  return { changed: false, previousNewPricePaise: null, edit: e, order: null };
}

/** Verify the payment for an `awaiting_payment` edit; on success → `paid` → supplier apply. */
export async function pay(db: Db, trip: Trip, e: Edit, payment: unknown) {
  if (e.status === 'paid' || e.status === 'pending_supplier' || e.status === 'confirmed') return e; // retry-safe
  if (e.status !== 'awaiting_payment')
    throw new HttpError(409, 'edit_not_payable', 'Get a fresh price first.');
  const p = (payment ?? {}) as { orderId?: string; razorpay_order_id?: string };
  const orderId = p.orderId ?? p.razorpay_order_id;
  if (orderId && orderId !== e.paymentRef) throw badRequest('Payment is for a different order.');
  if (!(await adapters().payments.verify({ ...p, orderId: e.paymentRef }))) {
    await track(db, 'edit_payment_failed', { kind: e.kind }, { tripId: trip.id });
    throw new HttpError(
      402,
      'payment_failed',
      'The payment didn’t go through. Nothing was charged. Try again?',
    );
  }
  const paymentId = (p as { razorpay_payment_id?: string }).razorpay_payment_id ?? e.paymentRef;
  const paid = await setStatus(db, e.id, 'paid', { paymentRef: paymentId });
  await track(db, 'edit_paid', { kind: e.kind, amountPaise: e.diffPaise }, { tripId: trip.id });
  return setStatus(db, paid.id, 'pending_supplier');
}

/** Free changes and refunds: confirm without payment (after a fresh re-quote). */
export async function confirmFree(db: Db, trip: Trip, e: Edit) {
  if (e.status === 'pending_supplier' || e.status === 'confirmed') return e;
  if ((e.diffPaise ?? 0) > 0) throw new HttpError(409, 'payment_required', 'This change needs payment.');
  if (!PAYABLE.includes(e.status))
    throw new HttpError(409, 'edit_not_payable', `This change is ${e.status}.`);
  return setStatus(db, e.id, 'pending_supplier');
}

async function notifyTraveller(db: Db, e: Edit, title: string, body: string, card?: UiCard) {
  if (e.requestedBy) {
    await adapters().push.send(e.requestedBy, title, body, {
      editId: e.id,
      tripId: e.tripId,
      kind: 'edit',
      route: `/edit/quote/${e.id}`,
    });
  }
  await db.insert(messages).values({
    tripId: e.tripId,
    sender: 'avni',
    body,
    uiCards: card ? [card] : null,
  });
}

/** What the change does to the booking once the supplier confirms. */
async function applyToBooking(db: Db, trip: Trip, e: Edit, b: Booking | null): Promise<string> {
  const now = new Date();
  const p = e.payload;
  if (e.kind === 'add_activity') {
    const [a] = await db
      .select()
      .from(addonCatalog)
      .where(eq(addonCatalog.id, String(p.addonId)))
      .limit(1);
    const day = typeof p.date === 'string' ? p.date : addDaysToDateString(trip.startDate, 1);
    const time = typeof p.time === 'string' ? p.time : (a?.availableSlots.times[0] ?? '09:00');
    const swapped = p.swapFor ? await loadBooking(db, trip.id, String(p.swapFor)) : null;
    const startAt = swapped ? swapped.startAt : zonedToUtc(`${day}T${time}:00`, trip.timezone);
    if (swapped) {
      await db
        .update(bookings)
        .set({ status: 'cancelled', details: { ...swapped.details, swappedByEdit: e.id }, updatedAt: now })
        .where(eq(bookings.id, swapped.id));
    }
    const dayIndex =
      Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${trip.startDate}T00:00:00Z`)) / 86_400_000) +
      1;
    await db.insert(bookings).values({
      tripId: trip.id,
      type: 'activity',
      title: a?.title ?? String(p.item),
      supplierName: 'Holiday Tribe partner',
      startAt,
      endAt: new Date(startAt.getTime() + (a?.durationMinutes ?? 120) * 60_000),
      dayIndex,
      locationName: a?.destinationCity ?? null,
      details: {
        addedVia: 'edit',
        editId: e.id,
        addonId: a?.id ?? null,
        people: p.people,
        swappedFor: swapped?.id ?? null,
      },
      pricePaise: (e.diffPaise ?? 0) + (swapped?.pricePaise ?? 0),
      inclusions: a?.pickupIncluded ? ['Hotel pickup'] : [],
    });
    return swapped
      ? `Swapped: ${a?.title ?? 'your activity'} replaces ${swapped.title} at ${formatTripTime(startAt, trip.timezone)}.`
      : `${a?.title ?? 'Your activity'} is booked for ${formatTripTime(startAt, trip.timezone)}.`;
  }
  if (!b) return 'Your change is confirmed.';
  const details = { ...(b.details ?? {}) } as Record<string, unknown>;
  const set: Partial<Booking> = { updatedAt: now };
  let msg: string;
  switch (e.kind) {
    case 'pickup_time': {
      const at = new Date(String(p.newStartAt));
      details.previousStartAt = b.startAt.toISOString();
      set.startAt = at;
      if (b.endAt) set.endAt = new Date(b.endAt.getTime() + (at.getTime() - b.startAt.getTime()));
      msg = `Your pickup is now ${formatTripTime(at, trip.timezone)}. The driver knows.`;
      break;
    }
    case 'meal_preference':
      details.mealPreference = p.meal ?? p.mealPreference ?? p.notes;
      msg = `${b.title} now has your meal preference: ${String(details.mealPreference ?? 'updated')}.`;
      break;
    case 'room_upgrade':
      details.roomType = String(p.item ?? '').split(' · ')[0] || 'Upgraded room';
      msg = `Upgraded: ${String(details.roomType)} at ${b.title}.`;
      break;
    case 'extra_night': {
      const n = Number(p.nights ?? 1);
      details.nights = Number(details.nights ?? 0) + n;
      if (b.endAt) set.endAt = new Date(b.endAt.getTime() + n * 86_400_000);
      msg = `${n} extra night${n > 1 ? 's' : ''} added at ${b.title}.`;
      break;
    }
    case 'cancel_activity':
      set.status = 'cancelled';
      msg = `${b.title} is cancelled.`;
      break;
    default:
      details.lastChange = { kind: e.kind, note: p.note ?? p.notes ?? null, at: now.toISOString() };
      msg = `${EDIT_LABELS[e.kind]} confirmed for ${b.title}.`;
  }
  if (e.kind !== 'cancel_activity' && e.newPricePaise != null) set.pricePaise = e.newPricePaise;
  set.details = details;
  await db.update(bookings).set(set).where(eq(bookings.id, b.id));
  return msg;
}

/**
 * Supplier apply (after payment, or straight away for free changes/refunds). Confirmed → booking, timeline,
 * offline pack, push + chat message. Failed → automatic refund, apology and a SEV3 ticket for the team.
 */
export async function applyEdit(db: Db, editId: string) {
  let e = await loadEdit(db, editId);
  if (e.status !== 'pending_supplier') return e;
  const [trip] = await db.select().from(trips).where(eq(trips.id, e.tripId)).limit(1);
  const b = e.bookingId ? await loadBooking(db, e.tripId, e.bookingId) : null;
  const res = b
    ? await adapters().suppliers.apply({ bookingId: b.id, kind: e.kind, payload: e.payload })
    : { ok: true, supplierRef: 'HT-INTERNAL' };
  if (res.ok) {
    const msg = await applyToBooking(db, trip!, e, b);
    e = await setStatus(db, e.id, 'confirmed', {
      payload: { ...e.payload, supplierRef: res.supplierRef ?? null },
    });
    await db
      .update(trips)
      .set({ offlinePackVersion: sql`${trips.offlinePackVersion} + 1`, updatedAt: new Date() })
      .where(eq(trips.id, e.tripId));
    let refundNote = '';
    if ((e.diffPaise ?? 0) < 0) {
      await adapters().payments.refund(`trip:${e.tripId}`, -e.diffPaise!);
      refundNote = ` ${formatINR(-e.diffPaise!)} is on its way back to your original payment method (5–7 days).`;
    }
    await notifyTraveller(
      db,
      e,
      'Change confirmed',
      `${msg}${refundNote} Your voucher is updated.`,
      b ? { type: 'booking_card', bookingId: b.id, title: b.title, status: 'confirmed' } : undefined,
    );
    if (e.ticketId) {
      await db
        .update(tickets)
        .set({ status: 'resolved', resolvedAt: new Date(), updatedAt: new Date() })
        .where(eq(tickets.id, e.ticketId));
    }
    await track(
      db,
      'edit_confirmed',
      { kind: e.kind, diff: e.diffPaise ?? 0 },
      { profileId: e.requestedBy, tripId: e.tripId },
    );
    return e;
  }
  // Failure: refund what was paid, apologise, hand to a person.
  const paidPaise = Math.max(0, e.diffPaise ?? 0);
  let refundId: string | null = null;
  if (paidPaise > 0) refundId = (await adapters().payments.refund(e.paymentRef ?? '', paidPaise)).id;
  const { ticket } = await createTicket(db, {
    trip: trip!,
    profileId: e.requestedBy,
    severity: 'SEV3',
    topic: 'change',
    channel: 'app',
    text: `Edit request: supplier could not confirm "${String(e.payload.item ?? EDIT_LABELS[e.kind])}"${refundId ? ` — refunded ${formatINR(paidPaise)} (${refundId})` : ''}.`,
    bookingId: b?.id ?? null,
    needsHuman: true,
    firstSender: 'system',
    aiSummary: `Supplier rejected ${EDIT_LABELS[e.kind]} on ${b?.title ?? 'trip'}: ${res.error ?? 'no reason'}. ${refundId ? `Auto-refunded ${formatINR(paidPaise)}.` : 'Nothing was charged.'} Call the traveller with options.`,
  });
  e = await setStatus(db, e.id, refundId ? 'refunded' : 'failed', {
    reason: res.error ?? 'supplier_failed',
    ticketId: e.ticketId ?? ticket.id,
    payload: { ...e.payload, refundId },
  });
  await notifyTraveller(
    db,
    e,
    'We couldn’t make that change',
    `Sorry — ${b?.supplierName ?? 'the supplier'} couldn’t confirm this change, so your plan stays as it was.${
      refundId ? ` We've refunded ${formatINR(paidPaise)} in full (5–7 days).` : ''
    } Someone from our team will call you with options.`,
    { type: 'escalation_card', ticketId: ticket.id, severity: 'SEV3', slaMinutes: 120 },
  );
  await track(
    db,
    'edit_failed',
    { kind: e.kind, refunded: !!refundId },
    { profileId: e.requestedBy, tripId: e.tripId },
  );
  return e;
}

/**
 * Run the supplier apply after the response when the platform supports it (Next `after`), else inline.
 * Returns a promise that settles when done (or immediately when deferred).
 */
export async function scheduleApply(db: Db, editId: string): Promise<void> {
  try {
    const { after } = await import('next/server');
    after(() => applyEdit(db, editId).then(() => undefined));
  } catch {
    await applyEdit(db, editId);
  }
}

// ───────────────────────── ops (agent-led) ─────────────────────────

export async function listOpsEdits(db: Db) {
  return db
    .select({
      edit: edits,
      tripCode: trips.code,
      bookingTitle: bookings.title,
      requesterName: profiles.fullName,
    })
    .from(edits)
    .innerJoin(trips, eq(trips.id, edits.tripId))
    .leftJoin(bookings, eq(bookings.id, edits.bookingId))
    .leftJoin(profiles, eq(profiles.id, edits.requestedBy))
    .where(sql`${trips.code} not like 'HT-DEMO-%'`) // KPI demo data
    .orderBy(desc(edits.createdAt))
    .limit(200);
}

/** Trip expert sends a quote for an agent-led request: the traveller gets a Price Card. */
export async function opsQuote(
  db: Db,
  editId: string,
  staffId: string,
  input: { diffPaise: number; note?: string; expiresInMinutes?: number },
) {
  const e = await loadEdit(db, editId);
  if (e.mode !== 'agent_led') throw badRequest('Self-serve changes are priced by the supplier.');
  if (!['draft', 'quoted', 'expired'].includes(e.status)) {
    throw new HttpError(409, 'edit_not_quotable', `This change is ${e.status.replace(/_/g, ' ')}.`);
  }
  const [trip] = await db.select().from(trips).where(eq(trips.id, e.tripId)).limit(1);
  const now = new Date();
  const oldPrice = e.oldPricePaise ?? 0;
  const updated = await setStatus(db, e.id, 'quoted', {
    diffPaise: input.diffPaise,
    newPricePaise: oldPrice + input.diffPaise,
    quoteExpiresAt: new Date(now.getTime() + (input.expiresInMinutes ?? 24 * 60) * 60_000),
    payload: { ...e.payload, note: input.note ?? null, quotedBy: staffId },
  });
  const card = await priceCard(db, updated);
  const [staff] = await db
    .select({ name: profiles.fullName })
    .from(profiles)
    .where(eq(profiles.id, staffId))
    .limit(1);
  const who = staff?.name.split(' ')[0] ?? 'Your trip expert';
  const body = `${who} sent a quote for ${card.item}: ${formatINRDiff(input.diffPaise)}.${input.note ? ` ${input.note}` : ''} Nothing is charged until you confirm.`;
  if (e.ticketId) {
    await db.insert(messages).values({
      tripId: e.tripId,
      ticketId: e.ticketId,
      sender: 'ops',
      senderProfileId: staffId,
      body,
      uiCards: [card],
    });
    await db
      .update(tickets)
      .set({
        status: 'human_active',
        assignedTo: staffId,
        firstHumanReplyAt: sql`coalesce(${tickets.firstHumanReplyAt}, now())`,
        updatedAt: new Date(),
      })
      .where(eq(tickets.id, e.ticketId));
  } else {
    await db
      .insert(messages)
      .values({ tripId: e.tripId, sender: 'ops', senderProfileId: staffId, body, uiCards: [card] });
  }
  if (e.requestedBy) {
    await adapters().push.send(
      e.requestedBy,
      'Your quote is ready',
      `${card.item}: ${formatINRDiff(input.diffPaise)}`,
      {
        editId: e.id,
        tripId: e.tripId,
        kind: 'edit',
        route: `/edit/quote/${e.id}`,
      },
    );
  }
  await track(
    db,
    'edit_quoted',
    { kind: e.kind, diffPaise: input.diffPaise, mode: 'agent_led' },
    { profileId: staffId, tripId: trip!.id },
  );
  return updated;
}

/** The trip's lead edits (shown on the trip). */
export async function tripEdits(db: Db, tripId: string) {
  return db.select().from(edits).where(eq(edits.tripId, tripId)).orderBy(desc(edits.createdAt));
}
