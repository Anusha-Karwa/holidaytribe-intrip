import { and, asc, desc, eq, gte, inArray, ne } from 'drizzle-orm';
import { addonCatalog, bookings, destinationKit, feedback, profiles, tickets } from '@ht/db';
import {
  EDIT_KINDS,
  SEV_ORDER,
  addDaysToDateString,
  fallbackSeverity,
  formatINR,
  formatIST,
  formatTripDay,
  formatTripTime,
  getTripPhase,
  localDateString,
  maxSeverity,
  referralEligible,
  triage,
  zonedToUtc,
  type EditKind,
  type Severity,
  type UiCard,
} from '@ht/shared';
import { adapters, type ToolDeclaration } from '../adapters';
import { signFileUrl } from '../adapters/mock';
import { evaluate, quote } from '../services/edits';
import { ensureReferralCode, referralUrl } from '../services/referrals';
import { createTicket, localEmergencyNumber, SLA_MS } from '../services/tickets';
import { type AvniCtx, tripContext } from './context';
import { searchKb } from './kb';

type Booking = typeof bookings.$inferSelect;
export interface ToolOutput {
  result: unknown;
  cards?: UiCard[];
  /** Set when the tool opened or joined a ticket. */
  ticketId?: string;
  severity?: Severity;
}

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
});
const s = (description: string, extra: Record<string, unknown> = {}) => ({
  type: 'string',
  description,
  ...extra,
});

/** Gemini function declarations (BUILD_SPEC §10.4). The mock LLM calls the same functions. */
export const TOOL_DECLARATIONS: ToolDeclaration[] = [
  {
    name: 'get_trip_context',
    description:
      "Trip phase, today's and tomorrow's items, members, profile flags, open tickets and recent Guardian events.",
    parameters: obj({}),
  },
  {
    name: 'get_booking_details',
    description:
      'Booking(s) with details, voucher URL and addresses. Use booking_id, or a name/city/flight number in booking_id for fuzzy matching, or filter by type/day_index.',
    parameters: obj({
      booking_id: s('Booking id, or text to match (title, city, flight number)'),
      type: s('Booking type', { enum: ['flight', 'hotel', 'transfer', 'activity', 'insurance', 'visa'] }),
      day_index: { type: 'integer', description: 'Trip day (1 = first day)' },
    }),
  },
  {
    name: 'search_destination_info',
    description:
      'Destination kit (food, forex, plugs, phrases, etiquette, emergency, embassy) plus knowledge-base search. Results carry is_sample.',
    parameters: obj(
      {
        query: s('What the traveller wants to know'),
        section: s('Kit section', {
          enum: [
            'food',
            'forex',
            'tipping',
            'plugs',
            'emergency',
            'embassy',
            'phrases',
            'etiquette',
            'connectivity',
          ],
        }),
        near_booking_id: s('Booking id or city to search near'),
      },
      ['query'],
    ),
  },
  {
    name: 'get_weather',
    description: 'Daily forecast (Open-Meteo) for a city on the trip.',
    parameters: obj({ date: s('YYYY-MM-DD, "today" or "tomorrow"'), city: s('City on the trip') }, ['date']),
  },
  {
    name: 'get_flight_status',
    description: 'Live status of a flight on the trip: status, delay, gate, terminal.',
    parameters: obj({ booking_id: s('Flight booking id or flight number; omit for the next flight') }),
  },
  {
    name: 'get_driver_status',
    description: 'Driver, vehicle, ETA and check-in for a transfer.',
    parameters: obj({ booking_id: s('Transfer booking id; omit for the next transfer') }),
  },
  {
    name: 'triage_issue',
    description: 'Classify an issue: severity, topic, sentiment, needs_human.',
    parameters: obj({ text: s('The issue in the traveller’s words') }, ['text']),
  },
  {
    name: 'escalate_to_human',
    description:
      'Open or update a support ticket and bring in a person from Holiday Tribe. Call immediately when the traveller asks for a person.',
    parameters: obj(
      {
        severity: s('SEV1–SEV4', { enum: ['SEV1', 'SEV2', 'SEV3', 'SEV4'] }),
        topic: s('Short topic'),
        summary: s('2–3 lines: who, what, where, what Avni tried'),
        booking_id: s('Related booking id'),
      },
      ['severity', 'topic', 'summary'],
    ),
  },
  {
    name: 'check_edit_rules',
    description: 'Whether a change is self-serve, needs an expert, or is blocked, with the reason.',
    parameters: obj(
      {
        booking_id: s('Booking id or name'),
        kind: s('Change kind', { enum: [...EDIT_KINDS] }),
        payload: { type: 'object', description: 'Change details, e.g. {"new_time":"04:00"} or {"nights":1}' },
      },
      ['kind'],
    ),
  },
  {
    name: 'quote_change',
    description:
      'Get the exact price for a change and return a price card for the traveller to confirm. Never applies the change.',
    parameters: obj(
      {
        booking_id: s('Booking id or name'),
        kind: s('Change kind', { enum: [...EDIT_KINDS] }),
        payload: {
          type: 'object',
          description: 'Change details, e.g. {"new_time":"04:00"}, {"nights":1}, {"addon_id":"…","people":4}',
        },
      },
      ['kind'],
    ),
  },
  {
    name: 'list_addons',
    description: 'Activities that can be added, with price and slots. Only when suggestions are appropriate.',
    parameters: obj({
      city: s('City'),
      date: s('YYYY-MM-DD'),
      tags: { type: 'array', items: { type: 'string' } },
    }),
  },
  {
    name: 'get_referral_link',
    description: 'The traveller’s Travel Circle code and link. Only after a happy moment.',
    parameters: obj({}),
  },
  {
    name: 'create_feedback_prompt',
    description: 'Show a feedback card for a booking that has ended.',
    parameters: obj({ booking_id: s('Booking id or name') }, ['booking_id']),
  },
];

const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

/** Resolve a booking from an id, a fuzzy reference ("Seminyak", "6E 1604") or a type (next upcoming). */
export async function resolveBooking(
  c: AvniCtx,
  ref?: unknown,
  type?: string | string[],
): Promise<Booking | null> {
  const types = type ? (Array.isArray(type) ? type : [type]) : null;
  const rows = await c.db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.tripId, c.trip.id),
        types ? inArray(bookings.type, types as Booking['type'][]) : undefined,
      ),
    )
    .orderBy(asc(bookings.startAt));
  if (isUuid(ref)) return rows.find((b) => b.id === ref) ?? null;
  if (typeof ref === 'string' && ref.trim()) {
    const q = ref.toLowerCase().trim();
    const words = q.split(/\s+/).filter((w) => w.length > 2);
    const hay = (b: Booking) =>
      `${b.title} ${b.locationName ?? ''} ${b.supplierName ?? ''} ${String(b.details.flightNo ?? '')}`.toLowerCase();
    const hit =
      rows.find((b) => hay(b).includes(q)) ?? rows.find((b) => words.some((w) => hay(b).includes(w)));
    if (hit) return hit;
  }
  const upcoming = rows.find(
    (b) => (b.endAt ?? b.startAt).getTime() >= c.now.getTime() - 2 * 3600_000 && b.status !== 'cancelled',
  );
  return upcoming ?? rows[rows.length - 1] ?? null;
}

function bookingFacts(b: Booking, tz: string) {
  const { mockFail: _mf, ...rest } = b;
  const details = { ...b.details };
  delete (details as Record<string, unknown>).mock;
  return {
    id: rest.id,
    type: rest.type,
    title: rest.title,
    status: rest.status,
    day: formatTripDay(b.startAt, tz),
    start_local: formatTripTime(b.startAt, tz),
    start_ist: formatIST(b.startAt),
    end_local: b.endAt ? `${formatTripDay(b.endAt, tz)} ${formatTripTime(b.endAt, tz)}` : null,
    location: b.locationName,
    address_en: b.addressEn,
    address_local: b.addressLocal,
    supplier: b.supplierName,
    supplier_phone: b.supplierPhone,
    details,
    inclusions: b.inclusions,
    cancellation_terms: b.cancellationTerms,
    free_cancel_until: b.freeCancelUntil
      ? `${formatTripDay(b.freeCancelUntil, tz)} ${formatTripTime(b.freeCancelUntil, tz)}`
      : null,
    voucher_url: b.voucherFileId ? signFileUrl(b.voucherFileId, 3600) : null,
  };
}

const bookingCard = (b: Booking, tz: string): UiCard => ({
  type: 'booking_card',
  bookingId: b.id,
  title: b.title,
  subtitle: `${formatTripDay(b.startAt, tz)} · ${formatTripTime(b.startAt, tz)}${b.locationName ? ` · ${b.locationName}` : ''}`,
  status: b.status,
});

async function openUrgent(c: AvniCtx) {
  return c.db
    .select({ id: tickets.id })
    .from(tickets)
    .where(
      and(
        eq(tickets.tripId, c.trip.id),
        ne(tickets.status, 'resolved'),
        inArray(tickets.severity, ['SEV1', 'SEV2']),
      ),
    )
    .limit(1);
}

function resolveDate(c: AvniCtx, date: unknown): string {
  const today = localDateString(c.now, c.trip.timezone);
  const d = String(date ?? 'today').toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  if (d.includes('tomorrow') || d === 'kal') return addDaysToDateString(today, 1);
  return today;
}

/** Converts {"new_time":"HH:MM"} (trip-local, same day as the booking) into newStartAt. */
function normalizePayload(
  c: AvniCtx,
  b: Booking | null,
  payload: Record<string, unknown> = {},
): Record<string, unknown> {
  const p: Record<string, unknown> = { ...payload };
  const t = p.new_time ?? p.newTime;
  if (b && typeof t === 'string' && /^\d{1,2}:\d{2}$/.test(t)) {
    const day = localDateString(b.startAt, c.trip.timezone);
    p.newStartAt = zonedToUtc(`${day}T${t.padStart(5, '0')}:00`, c.trip.timezone).toISOString();
  }
  if (p.addon_id && !p.addonId) p.addonId = p.addon_id;
  return p;
}

const KIND_TYPES: Partial<Record<EditKind, string>> = {
  pickup_time: 'transfer',
  room_upgrade: 'hotel',
  extra_night: 'hotel',
  meal_preference: 'hotel',
  cancel_activity: 'activity',
  change_hotel: 'hotel',
  change_flight: 'flight',
};

export async function executeTool(
  c: AvniCtx,
  name: string,
  args: Record<string, unknown>,
): Promise<ToolOutput> {
  const tz = c.trip.timezone;
  switch (name) {
    case 'get_trip_context':
      return { result: await tripContext(c) };

    case 'get_booking_details': {
      if (args.booking_id || args.type) {
        const b = await resolveBooking(c, args.booking_id, args.type as string | undefined);
        if (!b) return { result: { found: false } };
        return { result: { found: true, booking: bookingFacts(b, tz) }, cards: [bookingCard(b, tz)] };
      }
      const rows = await c.db
        .select()
        .from(bookings)
        .where(eq(bookings.tripId, c.trip.id))
        .orderBy(asc(bookings.startAt));
      const day =
        typeof args.day_index === 'number' ? rows.filter((b) => b.dayIndex === args.day_index) : rows;
      return { result: { found: day.length > 0, bookings: day.map((b) => bookingFacts(b, tz)) } };
    }

    case 'search_destination_info': {
      const query = String(args.query ?? '');
      const near = args.near_booking_id
        ? await resolveBooking(c, args.near_booking_id)
        : await resolveBooking(c, undefined, 'hotel');
      const city =
        (typeof args.near_booking_id === 'string' && !isUuid(args.near_booking_id)
          ? c.trip.destinationCities.find(
              (x) => x.toLowerCase() === String(args.near_booking_id).toLowerCase(),
            )
          : null) ??
        near?.locationName ??
        c.trip.destinationCities[0] ??
        null;
      const kit = await c.db
        .select()
        .from(destinationKit)
        .where(eq(destinationKit.country, c.trip.destinationCountry));
      const section = args.section as string | undefined;
      const items = kit.filter(
        (k) =>
          (section ? k.section === section : query.toLowerCase().includes(k.section)) &&
          (k.section !== 'food' || !k.city || !city || k.city === city),
      );
      const pref = c.profile.foodPref;
      let restaurants: {
        name: string;
        area: string;
        tags: string[];
        note: string;
        lat: number;
        lng: number;
      }[] = [];
      const food = items.find((k) => k.section === 'food');
      if (food) {
        restaurants = (food.content.restaurants as typeof restaurants) ?? [];
        if (pref === 'veg' || pref === 'jain') restaurants = restaurants.filter((r) => r.tags.includes(pref));
      }
      const kb = await searchKb(c.db, query, c.trip.id, 6);
      const cards: UiCard[] = restaurants.length
        ? [
            {
              type: 'list_card',
              title: `${pref === 'jain' ? 'Jain' : pref === 'veg' ? 'Vegetarian' : 'Food'} near ${city ?? 'you'} (sample listings)`,
              items: restaurants.slice(0, 4).map((r) => ({
                title: r.name,
                subtitle: `${r.area} · ${r.note}`,
                url: `https://maps.google.com/?q=${r.lat},${r.lng}`,
              })),
            },
          ]
        : [];
      return {
        result: {
          city,
          food_pref: pref,
          kit: items.map((k) => ({
            section: k.section,
            city: k.city,
            is_sample: k.isSample,
            content: k.section === 'food' ? { restaurants: restaurants.slice(0, 5) } : k.content,
          })),
          knowledge: kb.map((m) => ({
            title: m.title,
            content: m.content,
            source: m.source,
            is_sample: m.isSample,
            similarity: Number(m.similarity.toFixed(3)),
          })),
        },
        cards,
      };
    }

    case 'get_weather': {
      const date = resolveDate(c, args.date);
      const cityArg = typeof args.city === 'string' ? args.city : null;
      const hotels = await c.db
        .select()
        .from(bookings)
        .where(and(eq(bookings.tripId, c.trip.id), eq(bookings.type, 'hotel')))
        .orderBy(asc(bookings.startAt));
      const dayStart = zonedToUtc(`${date}T12:00:00`, tz).getTime();
      const hotel =
        (cityArg &&
          hotels.find((h) => (h.locationName ?? h.title).toLowerCase().includes(cityArg.toLowerCase()))) ||
        hotels.find(
          (h) =>
            h.startAt.getTime() - 12 * 3600_000 <= dayStart && dayStart <= (h.endAt ?? h.startAt).getTime(),
        ) ||
        hotels.find((h) => h.startAt.getTime() > dayStart) ||
        hotels[hotels.length - 1];
      if (!hotel?.lat || !hotel.lng) return { result: { available: false } };
      const w = await adapters().weather.getDaily(hotel.lat, hotel.lng, date);
      return {
        result: {
          city: hotel.locationName,
          day: formatTripDay(zonedToUtc(`${date}T12:00:00`, tz), tz),
          ...w,
        },
      };
    }

    case 'get_flight_status': {
      const b = await resolveBooking(c, args.booking_id, 'flight');
      if (!b) return { result: { found: false } };
      const flightNo = String(b.details.flightNo ?? '');
      const st = await adapters().flights.getStatus(flightNo, localDateString(b.startAt, tz));
      return {
        result: {
          found: true,
          booking_id: b.id,
          title: b.title,
          scheduled_local: formatTripTime(b.startAt, tz),
          day: formatTripDay(b.startAt, tz),
          ...st,
        },
        cards: [bookingCard(b, tz)],
      };
    }

    case 'get_driver_status': {
      const b = await resolveBooking(c, args.booking_id, 'transfer');
      if (!b) return { result: { found: false } };
      const d = await adapters().suppliers.driverStatus(b.id);
      return {
        result: {
          found: true,
          booking_id: b.id,
          title: b.title,
          pickup_local: formatTripTime(b.startAt, tz),
          day: formatTripDay(b.startAt, tz),
          meeting_point: b.details.meetingPoint ?? b.addressEn,
          ...d,
        },
        cards: [bookingCard(b, tz)],
      };
    }

    case 'triage_issue': {
      const r = triage(String(args.text ?? ''));
      return {
        result: {
          severity: fallbackSeverity(r),
          topic: r.topic,
          sentiment: /bad|angry|worst|terrible|upset|bekaar|ghatiya/i.test(String(args.text))
            ? 'negative'
            : 'neutral',
          language: r.language,
          needs_human: r.needsHuman,
        },
      };
    }

    case 'escalate_to_human': {
      const severity = (SEV_ORDER.includes(args.severity as Severity) ? args.severity : 'SEV2') as Severity;
      const b = args.booking_id ? await resolveBooking(c, args.booking_id) : null;
      return escalate(
        c,
        severity,
        String(args.topic ?? 'general'),
        String(args.summary ?? ''),
        b?.id ?? null,
      );
    }

    case 'check_edit_rules':
    case 'quote_change': {
      const kind = args.kind as EditKind;
      if (!EDIT_KINDS.includes(kind)) return { result: { error: 'unknown_kind' } };
      const b =
        KIND_TYPES[kind] || args.booking_id
          ? await resolveBooking(c, args.booking_id, KIND_TYPES[kind])
          : null;
      const payload = normalizePayload(c, b, (args.payload as Record<string, unknown>) ?? {});
      const who = { profileId: c.profile.id, member: c.member, staff: c.staff };
      if (name === 'check_edit_rules') {
        const { decision } = await evaluate(c.db, c.trip, who, b?.id, kind, payload);
        return {
          result: {
            booking: b ? { id: b.id, title: b.title, current_local: formatTripTime(b.startAt, tz) } : null,
            ...decision,
          },
        };
      }
      const q = await quote(c.db, c.trip, who, b?.id, kind, payload);
      if (q.decision.mode === 'blocked') return { result: { ...q.decision } };
      if (q.decision.mode === 'agent_led') {
        return {
          result: {
            mode: 'agent_led',
            reason: q.decision.reasonText,
            request_sent: true,
            ticket_id: q.ticketId,
          },
          cards: [
            {
              type: 'escalation_card',
              ticketId: q.ticketId!,
              severity: 'SEV3',
              slaMinutes: SLA_MS.SEV3! / 60_000,
            },
          ],
          ticketId: q.ticketId ?? undefined,
        };
      }
      const e = q.edit;
      return {
        result: {
          mode: 'self_serve',
          edit_id: e.id,
          item: q.item,
          old_total: formatINR(e.oldPricePaise ?? 0),
          new_total: formatINR(e.newPricePaise ?? 0),
          difference: formatINR(e.diffPaise ?? 0),
          diff_paise: e.diffPaise,
          expires_in_minutes: 10,
          needs_traveller_confirmation: true,
        },
        cards: [
          {
            type: 'price_card',
            editId: e.id,
            item: q.item,
            oldPricePaise: e.oldPricePaise ?? 0,
            newPricePaise: e.newPricePaise ?? 0,
            diffPaise: e.diffPaise ?? 0,
            expiresAt: e.quoteExpiresAt?.toISOString() ?? null,
            inclusions: b?.inclusions ?? [],
            terms: b?.cancellationTerms ?? null,
          },
        ],
      };
    }

    case 'list_addons': {
      if ((await openUrgent(c)).length)
        return { result: { allowed: false, reason: 'A support issue is open; no suggestions now.' } };
      const city =
        typeof args.city === 'string'
          ? args.city
          : ((await resolveBooking(c, undefined, 'hotel'))?.locationName ?? c.trip.destinationCities[0]);
      const rows = await c.db
        .select()
        .from(addonCatalog)
        .where(eq(addonCatalog.destinationCity, String(city)));
      const tags = Array.isArray(args.tags) ? (args.tags as string[]) : [];
      const list = rows.filter((a) => !tags.length || tags.some((t) => a.tags.includes(t))).slice(0, 4);
      return {
        result: {
          allowed: true,
          city,
          items: list.map((a) => ({
            id: a.id,
            title: a.title,
            price_per_person: formatINR(a.pricePaisePerPerson),
            duration_minutes: a.durationMinutes,
            slots: a.availableSlots.times,
            places_left: a.availableSlots.remainingPerSlot,
          })),
        },
        cards: list.length
          ? [
              {
                type: 'list_card',
                title: `Ideas in ${city}`,
                items: list.map((a) => ({
                  title: a.title,
                  subtitle: a.description,
                  pricePaise: a.pricePaisePerPerson,
                  addonId: a.id,
                })),
              },
            ]
          : [],
      };
    }

    case 'get_referral_link': {
      // Same rules as the referral card (§13): a happy moment, no open ticket, nothing urgent in
      // the last 24 h, and no rating ≤ 2 on this trip. The traveller asking counts as interest.
      const phase = getTripPhase(c.trip, c.now);
      const [tix, given] = await Promise.all([
        c.db
          .select({ severity: tickets.severity, status: tickets.status, createdAt: tickets.createdAt })
          .from(tickets)
          .where(eq(tickets.tripId, c.trip.id)),
        c.db
          .select({ rating: feedback.rating })
          .from(feedback)
          .where(and(eq(feedback.tripId, c.trip.id), eq(feedback.profileId, c.profile.id))),
      ]);
      const happy =
        phase === 'post_trip' || c.trip.visaStatus === 'approved' || given.some((f) => f.rating === 5);
      const ok = referralEligible({
        moment: happy ? 'post_trip' : null,
        phase,
        now: new Date(),
        shownThisPhase: 0,
        tickets: tix,
        minRatingThisTrip: given.length ? Math.min(...given.map((f) => f.rating)) : null,
      });
      if (!ok.ok)
        return { result: { allowed: false, reason: 'Referral links are shared after a happy moment.' } };
      const code = await ensureReferralCode(c.db, c.profile.id);
      const url = referralUrl(code);
      return {
        result: {
          allowed: true,
          code,
          url,
          reward: 'Friends get ₹1,500 off their first trip; you get ₹1,500 credit when they book.',
        },
        cards: [
          {
            type: 'confirm_card',
            title: 'Travel Circle',
            body: `Your code ${code} gives friends ₹1,500 off.`,
            action: { label: 'Share my link', kind: 'share_referral', payload: { url, code } },
          },
        ],
      };
    }

    case 'create_feedback_prompt': {
      const b = await resolveBooking(c, args.booking_id);
      if (!b) return { result: { found: false } };
      const ended = (b.endAt ?? b.startAt).getTime() <= c.now.getTime();
      if (!ended) return { result: { found: true, ended: false } };
      return {
        result: { found: true, ended: true, booking_id: b.id },
        cards: [
          {
            type: 'confirm_card',
            title: `How was ${b.title}?`,
            body: 'Three taps. It helps other families.',
            action: { label: 'Rate it', kind: 'open_url', payload: { path: `/feedback/${b.id}` } },
          },
        ],
      };
    }

    default:
      return { result: { error: `unknown_tool ${name}` } };
  }
}

/** Open (or raise) the chat ticket and bring in a person. Returns an escalation card. */
export async function escalate(
  c: AvniCtx,
  severity: Severity,
  topic: string,
  summary: string,
  bookingId: string | null,
  text?: string,
): Promise<ToolOutput> {
  const since = new Date(c.now.getTime() - 6 * 3600_000);
  const [existing] = await c.db
    .select()
    .from(tickets)
    .where(
      and(
        eq(tickets.tripId, c.trip.id),
        eq(tickets.openedBy, c.profile.id),
        ne(tickets.status, 'resolved'),
        gte(tickets.createdAt, since),
      ),
    )
    .orderBy(desc(tickets.createdAt))
    .limit(1);
  let ticketId: string;
  let sev = severity;
  if (existing) {
    sev = maxSeverity(existing.severity, severity);
    const sla = SLA_MS[sev];
    await c.db
      .update(tickets)
      .set({
        severity: sev,
        status: existing.status === 'human_active' ? 'human_active' : 'waiting_human',
        aiSummary: summary || existing.aiSummary,
        slaDueAt: existing.firstHumanReplyAt ? existing.slaDueAt : sla ? new Date(Date.now() + sla) : null,
        updatedAt: new Date(),
      })
      .where(eq(tickets.id, existing.id));
    ticketId = existing.id;
  } else {
    const { ticket } = await createTicket(c.db, {
      trip: c.trip,
      profileId: c.profile.id,
      severity,
      topic,
      channel: 'app',
      text: text ?? summary,
      bookingId,
      aiSummary: summary,
      needsHuman: true,
      language: c.language === 'hi' ? 'hi' : 'en',
    });
    ticketId = ticket.id;
  }
  const [agent] = existing?.assignedTo
    ? await c.db
        .select({ name: profiles.fullName })
        .from(profiles)
        .where(eq(profiles.id, existing.assignedTo))
        .limit(1)
    : await c.db.select({ name: profiles.fullName }).from(profiles).where(eq(profiles.role, 'ops')).limit(1);
  const sla = SLA_MS[sev];
  return {
    result: {
      ticket_id: ticketId,
      severity: sev,
      expected_wait_minutes: sla ? Math.max(1, Math.round(sla / 60_000)) : null,
      agent_first_name: agent?.name.split(' ')[0] ?? null,
      local_emergency_number: await localEmergencyNumber(c.db, c.trip),
    },
    cards: [
      {
        type: 'escalation_card',
        ticketId,
        severity: sev,
        agentName: existing?.assignedTo ? (agent?.name.split(' ')[0] ?? null) : null,
        slaMinutes: sla ? Math.max(1, Math.round(sla / 60_000)) : null,
      },
    ],
    ticketId,
    severity: sev,
  };
}
