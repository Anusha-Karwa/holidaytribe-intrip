/**
 * Supplier scoring — BUILD_SPEC §12. Pure.
 *
 *   score = (C × m + weighted_sum_of_ratings) / (C + weighted_n)
 *   C = 10; m = average rating of supplier items with the same type + city + price band
 *   (if an expert inspection score exists: m = 0.5 × prior + 0.5 × expert score)
 *   Reviews older than 12 months weigh 0.5. Only verified reviews count.
 */

export const SCORING_C = 10;
/** Used when no peer item has reviews yet. */
export const DEFAULT_PRIOR = 4.3;
export const OLD_REVIEW_MS = 365 * 24 * 3600_000;
export const OLD_REVIEW_WEIGHT = 0.5;
export const NEW_ITEM_THRESHOLD = 5;
export const LOW_RATING = 2;
export const RED_FLAG_WINDOW_MS = 30 * 24 * 3600_000;
export const REMOVE_DEFAULT_SCORE = 3.8;
export const REMOVE_DEFAULT_MIN_REVIEWS = 20;

export type FeedbackService = 'transfer' | 'hotel' | 'activity' | 'trip';

/** Tag chips per service (§12). Negatives are never hidden. */
export const FEEDBACK_TAGS: Record<FeedbackService, { positive: string[]; negative: string[] }> = {
  transfer: {
    positive: ['On time', 'Driver waited', 'Clean car', 'Helped with luggage'],
    negative: ['Late pickup', 'Hard to find driver', 'Unsafe driving'],
  },
  hotel: {
    positive: ['Great for kids', 'Veg-friendly breakfast', 'Close to beach', 'Helpful staff'],
    negative: ['Room smaller than photos', 'Noisy', 'Not clean'],
  },
  activity: {
    positive: ['Worth the money', 'Good for elders', 'Great guide'],
    negative: ['Too rushed', 'Crowded', 'Hidden costs'],
  },
  trip: {
    positive: ['Well planned', 'Relaxed pace', 'Great hotels', 'Helpful support'],
    negative: ['Too packed', 'Long drives', 'Slow support'],
  },
};
export const INDIA_TAGS = [
  'Indian food available',
  'Jain options',
  'Hindi-speaking staff',
  'Good for parents',
];

const NEGATIVE = new Set(Object.values(FEEDBACK_TAGS).flatMap((s) => s.negative));
export const isNegativeTag = (tag: string) => NEGATIVE.has(tag);

/** Booking type → which tag set the feedback flow shows. */
export function feedbackServiceFor(bookingType: string | null | undefined): FeedbackService {
  if (!bookingType) return 'trip';
  if (bookingType === 'transfer') return 'transfer';
  if (bookingType === 'hotel') return 'hotel';
  return 'activity';
}

export function reviewWeight(createdAt: Date, now: Date): number {
  return now.getTime() - createdAt.getTime() > OLD_REVIEW_MS ? OLD_REVIEW_WEIGHT : 1;
}

export interface ScoredReview {
  rating: number;
  createdAt: Date;
  verified: boolean;
  tags?: string[];
}

export interface Aggregate {
  n: number;
  ratingSum: number;
  weightedN: number;
  weightedSum: number;
}

/** Sum verified reviews (plus an imported baseline that counts as recent and verified). */
export function aggregate(
  reviews: ScoredReview[],
  now: Date,
  imported: { n: number; ratingSum: number } = { n: 0, ratingSum: 0 },
): Aggregate {
  const out: Aggregate = {
    n: imported.n,
    ratingSum: imported.ratingSum,
    weightedN: imported.n,
    weightedSum: imported.ratingSum,
  };
  for (const r of reviews) {
    if (!r.verified) continue;
    const w = reviewWeight(r.createdAt, now);
    out.n += 1;
    out.ratingSum += r.rating;
    out.weightedN += w;
    out.weightedSum += w * r.rating;
  }
  return out;
}

/** m: peer average, blended 50/50 with the expert inspection score when there is one. */
export function priorFor(peerAverages: number[], expertScore?: number | null): number {
  const usable = peerAverages.filter((x) => Number.isFinite(x) && x > 0);
  const peer = usable.length ? usable.reduce((a, b) => a + b, 0) / usable.length : DEFAULT_PRIOR;
  return expertScore != null ? 0.5 * peer + 0.5 * expertScore : peer;
}

export function bayesianScore(prior: number, weightedSum: number, weightedN: number, c = SCORING_C): number {
  return (c * prior + weightedSum) / (c + weightedN);
}

export const round2 = (x: number) => Math.round(x * 100) / 100;

export interface TagCount {
  tag: string;
  count: number;
  positive: boolean;
}

/** Merge tag counts; keeps negatives in the list (top positives + every negative with a count). */
export function topTags(base: TagCount[], extra: string[][], limit = 6): TagCount[] {
  const counts = new Map<string, TagCount>();
  for (const t of base) counts.set(t.tag, { ...t });
  for (const tags of extra)
    for (const tag of tags) {
      const cur = counts.get(tag) ?? { tag, count: 0, positive: !isNegativeTag(tag) };
      cur.count += 1;
      counts.set(tag, cur);
    }
  const all = [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  const pos = all.filter((t) => t.positive).slice(0, limit);
  const neg = all.filter((t) => !t.positive).slice(0, 3);
  return [...pos, ...neg];
}

export interface QualityInput {
  reviews: ScoredReview[];
  score: number;
  n: number;
  now: Date;
}

/** red: 2+ ratings ≤ 2 in 30 days · remove_default: score < 3.8 after 20+ reviews. */
export function qualityFlag(q: QualityInput): 'red' | 'remove_default' | null {
  const lows = q.reviews.filter(
    (r) =>
      r.verified && r.rating <= LOW_RATING && q.now.getTime() - r.createdAt.getTime() <= RED_FLAG_WINDOW_MS,
  ).length;
  if (lows >= 2) return 'red';
  if (q.n >= REMOVE_DEFAULT_MIN_REVIEWS && q.score < REMOVE_DEFAULT_SCORE) return 'remove_default';
  return null;
}

/** Simple label for the review card: "4.8 ★ from 2 Holiday Tribe travellers". */
export function reviewCardLine(rawAverage: number, n: number): string {
  if (!n) return 'No Holiday Tribe reviews yet';
  return `${rawAverage.toFixed(1)} ★ from ${n} Holiday Tribe traveller${n === 1 ? '' : 's'}`;
}

/** Keyword tagging + sentiment for comments when no model is available (mock AI tagging). */
const KEYWORDS: [RegExp, string][] = [
  [/late|delay|waited (long|forever)|der se/i, 'Late pickup'],
  [/dirty|not clean|smell|ganda/i, 'Not clean'],
  [/noisy|noise|loud|shor/i, 'Noisy'],
  [/small|tiny|chhota/i, 'Room smaller than photos'],
  [/crowd|bheed/i, 'Crowded'],
  [/rush|hurry|jaldi/i, 'Too rushed'],
  [/hidden|extra charge|extra cost/i, 'Hidden costs'],
  [/kid|child|bachch/i, 'Great for kids'],
  [/jain/i, 'Jain options'],
  [/veg|paneer|dal|indian food|khana/i, 'Indian food available'],
  [/hindi/i, 'Hindi-speaking staff'],
  [/parent|elder|mummy|papa|dadi|nani/i, 'Good for parents'],
  [/staff|helpful|friendly|warm/i, 'Helpful staff'],
  [/guide/i, 'Great guide'],
  [/on time|punctual/i, 'On time'],
  [/beach/i, 'Close to beach'],
];
const NEG_WORDS =
  /bad|terrible|worst|poor|rude|dirty|late|never again|disappoint|bekaar|kharab|not good|unsafe/i;
const POS_WORDS = /great|amazing|loved|lovely|wonderful|excellent|best|perfect|good|badhiya|accha|mast/i;

export function keywordTagging(comment: string, rating: number) {
  const aiTags = [...new Set(KEYWORDS.filter(([re]) => re.test(comment)).map(([, t]) => t))];
  const neg = NEG_WORDS.test(comment);
  const pos = POS_WORDS.test(comment);
  const sentiment: 'pos' | 'neu' | 'neg' =
    rating <= 2 || (neg && !pos) ? 'neg' : rating >= 4 && !neg ? 'pos' : 'neu';
  const summary = comment.length > 120 ? `${comment.slice(0, 117)}…` : comment;
  return { aiTags, sentiment, summary };
}
