/**
 * Referrals, add-on suggestions, next-trip ideas, feedback asks and push quiet hours — BUILD_SPEC §8.4, §12, §13.
 * Pure (no I/O); the server gathers the inputs.
 */
import type { Phase } from './enums';
import { addDaysToDateString, isWithinLocalHours, localDateString, zonedToUtc } from './time';

const HOUR = 3600_000;
const DAY = 24 * HOUR;

// ───────────────────────── referrals ─────────────────────────
export const REFERRAL_MOMENTS = ['visa_approved', 'trip_peak', 'post_trip'] as const;
export type ReferralMoment = (typeof REFERRAL_MOMENTS)[number];
export const REFERRAL_REWARD_PAISE = 150_000; // ₹1,500 off for the friend
export const REFERRER_CREDIT_PAISE = 150_000; // ₹1,500 credit for the referrer
export const REFERRAL_BLOCK_AFTER_URGENT_MS = DAY;

export interface TicketLite {
  severity: string;
  status: string;
  createdAt: Date;
}

export interface ReferralInput {
  moment: ReferralMoment | null;
  phase: Phase;
  now: Date;
  /** Referral cards already shown to this traveller in this phase. */
  shownThisPhase: number;
  tickets: TicketLite[];
  /** Lowest rating this traveller gave on this trip (null = none). */
  minRatingThisTrip: number | null;
}

export type Decision = { ok: true } | { ok: false; reason: string };

export const isOpenTicket = (t: Pick<TicketLite, 'status'>) => t.status !== 'resolved';

export function referralEligible(r: ReferralInput): Decision {
  if (!r.moment) return { ok: false, reason: 'no_moment' };
  if (r.shownThisPhase >= 1) return { ok: false, reason: 'already_shown_this_phase' };
  if (r.tickets.some(isOpenTicket)) return { ok: false, reason: 'open_ticket' };
  if (
    r.tickets.some(
      (t) =>
        (t.severity === 'SEV1' || t.severity === 'SEV2') &&
        r.now.getTime() - t.createdAt.getTime() < REFERRAL_BLOCK_AFTER_URGENT_MS,
    )
  )
    return { ok: false, reason: 'recent_urgent_ticket' };
  if (r.minRatingThisTrip != null && r.minRatingThisTrip <= 2) return { ok: false, reason: 'low_rating' };
  return { ok: true };
}

/** Which happy moment applies right now (if any). */
export function referralMoment(m: {
  phase: Phase;
  visaStatus: string;
  hadPeakActivity: boolean;
}): ReferralMoment | null {
  if (m.phase === 'post_trip') return 'post_trip';
  if (m.phase === 'in_trip' && m.hadPeakActivity) return 'trip_peak';
  if (m.phase === 'pre_trip' && m.visaStatus === 'approved') return 'visa_approved';
  return null;
}

export const REFERRAL_TITLES: Record<ReferralMoment, string> = {
  visa_approved: 'Visa sorted! Know someone planning a holiday?',
  trip_peak: 'Glad you loved it! Share the joy with a friend.',
  post_trip: 'Welcome home. Give a friend ₹1,500 off their first trip.',
};

// ───────────────────────── add-on suggestions ─────────────────────────
export const PRE_TRIP_ADDON_CATEGORIES = ['esim', 'insurance', 'room_upgrade'];
export const ADDON_MIN_SCORE = 4;
export const ADDON_EXPENSIVE_PAISE = 800_000; // ₹8,000 per person
export const RAIN_THRESHOLD = 70;
export const CLEAR_THRESHOLD = 30;
export const SCARCITY_MAX = 3;

export interface AddonLite {
  id: string;
  title: string;
  category: string;
  destinationCity: string;
  pricePaisePerPerson: number;
  durationMinutes: number;
  tags: string[];
  /** Real remaining slots (null = plenty / unknown). */
  slotsLeft: number | null;
}

export interface AddonContext {
  phase: Phase;
  now: Date;
  timezone: string;
  hasOpenTicket: boolean;
  /** Suggestion cards already shown to this traveller on this trip-local day. */
  shownToday: number;
  /** Longest free window (minutes) today or tomorrow. */
  longestFreeWindowMinutes: number;
  hasKids: boolean;
  hasElders: boolean;
  occasion: string | null;
  rainProbability: number | null;
  currentCity: string | null;
  dismissedCategories: string[];
  budgetBand: string;
  /** Add-ons already booked on the trip (never suggest again). */
  bookedAddonIds: string[];
}

export function addonEligible(
  c: Pick<AddonContext, 'phase' | 'now' | 'timezone' | 'hasOpenTicket' | 'shownToday'>,
): Decision {
  if (c.phase === 'post_trip') return { ok: false, reason: 'post_trip' };
  if (c.hasOpenTicket) return { ok: false, reason: 'open_ticket' };
  if (c.shownToday >= 1) return { ok: false, reason: 'already_today' };
  if (isWithinLocalHours(c.now, c.timezone, 22, 8)) return { ok: false, reason: 'quiet_hours' };
  return { ok: true };
}

export interface ScoredAddon {
  addon: AddonLite;
  score: number;
  reasons: string[];
}

export function scoreAddon(a: AddonLite, c: AddonContext): ScoredAddon {
  let score = 0;
  const reasons: string[] = [];
  if (c.longestFreeWindowMinutes >= a.durationMinutes + 60) {
    score += 3;
    reasons.push('free_window');
  }
  const tagFit =
    (a.tags.includes('kids_ok') && c.hasKids) ||
    (a.tags.includes('elder_friendly') && c.hasElders) ||
    (a.tags.includes('romantic') && !!c.occasion);
  if (tagFit) {
    score += 2;
    reasons.push('tag_fit');
  }
  const rain = c.rainProbability;
  if (
    rain != null &&
    ((rain >= RAIN_THRESHOLD && a.tags.includes('rain_ok')) ||
      (rain <= CLEAR_THRESHOLD && a.tags.includes('outdoor')))
  ) {
    score += 2;
    reasons.push('weather_fit');
  }
  if (c.currentCity && a.destinationCity === c.currentCity) {
    score += 1;
    reasons.push('same_city');
  }
  if (c.dismissedCategories.includes(a.category)) {
    score -= 5;
    reasons.push('dismissed_before');
  }
  if (a.pricePaisePerPerson > ADDON_EXPENSIVE_PAISE && c.budgetBand === 'mid') {
    score -= 3;
    reasons.push('over_budget');
  }
  return { addon: a, score, reasons };
}

/** Best add-on with score ≥ 4, or null. Pre-trip only eSIM / insurance / room upgrade. */
export function pickAddon(addons: AddonLite[], c: AddonContext): ScoredAddon | null {
  if (!addonEligible(c).ok) return null;
  const pool = addons.filter(
    (a) =>
      !c.bookedAddonIds.includes(a.id) &&
      (a.slotsLeft == null || a.slotsLeft > 0) &&
      (c.phase === 'in_trip' || PRE_TRIP_ADDON_CATEGORIES.includes(a.category)),
  );
  const scored = pool
    .map((a) => scoreAddon(a, c))
    .sort((x, y) => y.score - x.score || x.addon.pricePaisePerPerson - y.addon.pricePaisePerPerson);
  const best = scored[0];
  return best && best.score >= ADDON_MIN_SCORE ? best : null;
}

/** "Only N left" only when it is really true. */
export const scarcityLabel = (slotsLeft: number | null) =>
  slotsLeft != null && slotsLeft > 0 && slotsLeft <= SCARCITY_MAX ? slotsLeft : null;

/** Short human reason for the card header. */
export function addonReason(s: ScoredAddon, rainProbability: number | null): string {
  if (s.reasons.includes('weather_fit') && (rainProbability ?? 0) >= RAIN_THRESHOLD) return 'Rain-proof idea';
  if (s.reasons.includes('free_window')) return 'You have free time';
  if (s.reasons.includes('tag_fit')) return 'Picked for your group';
  return 'Avni suggests';
}

// ───────────────────────── next trip ─────────────────────────
export interface NextTripIdea {
  name: string;
  why: string;
}

interface NextTripRule {
  destination: RegExp;
  when: (s: { tags: string[]; hasKids: boolean; occasion: string | null }) => boolean;
  title: string;
  ideas: NextTripIdea[];
}

const has = (tags: string[], ...want: string[]) => want.some((w) => tags.includes(w));

const NEXT_TRIP_RULES: NextTripRule[] = [
  {
    destination: /bali|indonesia/i,
    when: (s) =>
      has(s.tags, 'villas', 'relaxed', 'Relaxed pace', 'Great hotels', 'Helpful staff', 'Great for kids'),
    title: 'Loved the villas and slow pace? Three ideas for your next holiday',
    ideas: [
      { name: 'Phuket', why: 'Pool villas, calm beaches, 4 h from Delhi' },
      { name: 'Maldives', why: 'One-island resorts, zero planning' },
      { name: 'Langkawi', why: 'Rainforest and quiet beaches, great value' },
    ],
  },
  {
    destination: /dubai|uae|emirates/i,
    when: (s) => s.hasKids,
    title: 'More cities your kids will love',
    ideas: [
      { name: 'Singapore', why: 'Zoo, Sentosa and easy food for families' },
      { name: 'Abu Dhabi', why: 'Theme parks and a short hop from home' },
    ],
  },
  {
    destination: /thai|phuket|bangkok|krabi/i,
    when: (s) => s.occasion === 'honeymoon' || s.occasion === 'anniversary' || has(s.tags, 'couple'),
    title: 'Two more for the two of you',
    ideas: [
      { name: 'Vietnam', why: 'Ha Long Bay cruise and Hoi An lanterns' },
      { name: 'Bali', why: 'Private pool villas and sunset dinners' },
    ],
  },
];

const FALLBACK_IDEAS: NextTripIdea[] = [
  { name: 'Singapore', why: 'Easy, safe and great for every age' },
  { name: 'Vietnam', why: 'Great value, wonderful food' },
  { name: 'Bali', why: 'Villas, temples and slow days' },
];

export function nextTripIdeas(s: {
  destination: string;
  topTags: string[];
  hasKids: boolean;
  occasion: string | null;
}): { title: string; ideas: NextTripIdea[] } {
  const ctx = { tags: s.topTags, hasKids: s.hasKids, occasion: s.occasion };
  const rule = NEXT_TRIP_RULES.find((r) => r.destination.test(s.destination) && r.when(ctx));
  if (rule) return { title: rule.title, ideas: rule.ideas.slice(0, 3) };
  const ideas = FALLBACK_IDEAS.filter((i) => !new RegExp(i.name, 'i').test(s.destination)).slice(0, 3);
  return { title: 'Three ideas for your next holiday', ideas };
}

// ───────────────────────── feedback asks ─────────────────────────
export interface FeedbackBookingLite {
  id: string;
  type: string;
  title: string;
  startAt: Date;
  endAt: Date | null;
  status: string;
  details?: Record<string, unknown>;
}

export interface FeedbackAsk {
  key: string; // dedupe: `${bookingId|trip}:${stage}`
  bookingId: string | null;
  stage: 'quick' | 'full' | 'trip';
  dueAt: Date;
  title: string;
  /** Quick hotel check: "All good with your room?" Yes / Not really. */
  quickRoom?: boolean;
}

/** Every ask the plan implies (§12 "When to ask"); the scheduler filters by now/asked/answered. */
export function feedbackAsks(
  trip: { startDate: string; endDate: string; timezone: string; title: string },
  rows: FeedbackBookingLite[],
): FeedbackAsk[] {
  const live = rows
    .filter((b) => b.status !== 'cancelled')
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  const out: FeedbackAsk[] = [];
  // The arrival transfer is the trip's first transfer (airport → first hotel).
  const arrivalId = live.find((b) => b.type === 'transfer')?.id;
  for (const b of live) {
    if (b.id === arrivalId) {
      const hotel = live.find((h) => h.type === 'hotel' && h.startAt.getTime() >= b.startAt.getTime());
      const base = hotel ? hotel.startAt : new Date((b.endAt ?? b.startAt).getTime());
      out.push({
        key: `${b.id}:quick`,
        bookingId: b.id,
        stage: 'quick',
        dueAt: new Date(base.getTime() + 30 * 60_000),
        title: b.title,
      });
    } else if (b.type === 'hotel') {
      const firstNight = localDateString(b.startAt, trip.timezone);
      out.push({
        key: `${b.id}:quick`,
        bookingId: b.id,
        stage: 'quick',
        dueAt: zonedToUtc(`${addDaysToDateString(firstNight, 1)}T09:00:00`, trip.timezone),
        title: b.title,
        quickRoom: true,
      });
      if (b.endAt)
        out.push({ key: `${b.id}:full`, bookingId: b.id, stage: 'full', dueAt: b.endAt, title: b.title });
    } else if (b.type === 'activity') {
      const end = b.endAt ?? new Date(b.startAt.getTime() + 2 * HOUR);
      out.push({
        key: `${b.id}:full`,
        bookingId: b.id,
        stage: 'full',
        dueAt: new Date(end.getTime() + HOUR),
        title: b.title,
      });
    }
  }
  out.push({
    key: 'trip:trip',
    bookingId: null,
    stage: 'trip',
    dueAt: zonedToUtc(`${addDaysToDateString(trip.endDate, 1)}T10:00:00`, trip.timezone),
    title: trip.title,
  });
  return out.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}

export const FEEDBACK_ASK_EXPIRY_MS = 3 * DAY;

/**
 * The one ask to send now: due, not answered, not already asked, not stale; none if the
 * traveller was asked in the last 24 h or has an open ticket (ask again after it is resolved).
 */
export function nextFeedbackAsk(
  asks: FeedbackAsk[],
  s: { now: Date; answered: Set<string>; asked: Set<string>; lastAskAt: Date | null; hasOpenTicket: boolean },
): FeedbackAsk | null {
  if (s.hasOpenTicket) return null;
  if (s.lastAskAt && s.now.getTime() - s.lastAskAt.getTime() < DAY) return null;
  const due = asks.filter(
    (a) =>
      a.dueAt.getTime() <= s.now.getTime() &&
      s.now.getTime() - a.dueAt.getTime() <= FEEDBACK_ASK_EXPIRY_MS &&
      !s.answered.has(a.key) &&
      !s.asked.has(a.key),
  );
  // Latest due first: the freshest memory gets the ask.
  return due.at(-1) ?? null;
}

export const needsRecovery = (rating: number, notReally = false) => notReally || rating <= 2;
export const isPeakMoment = (bookingType: string | null, rating: number) =>
  bookingType === 'activity' && rating === 5;

// ───────────────────────── push quiet hours ─────────────────────────
export type PushKind =
  | 'visa'
  | 'pack'
  | 'reminder'
  | 'guardian'
  | 'ops_reply'
  | 'edit'
  | 'feedback'
  | 'referral'
  | 'page'
  | 'other';

export const QUIET_START = 22;
export const QUIET_END = 7;

/** 22:00–07:00 trip-local is quiet, except Guardian SEV1/SEV2, ticket replies and staff pages. */
export function pushAllowedNow(p: {
  kind: PushKind;
  severity?: string | null;
  now: Date;
  timezone: string;
}): boolean {
  if (p.kind === 'ops_reply' || p.kind === 'page') return true;
  if (p.kind === 'guardian' && (p.severity === 'SEV1' || p.severity === 'SEV2')) return true;
  return !isWithinLocalHours(p.now, p.timezone, QUIET_START, QUIET_END);
}
