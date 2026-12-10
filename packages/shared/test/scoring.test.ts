import { describe, expect, it } from 'vitest';
import {
  aggregate,
  bayesianScore,
  feedbackServiceFor,
  FEEDBACK_TAGS,
  isNegativeTag,
  keywordTagging,
  priorFor,
  qualityFlag,
  reviewCardLine,
  reviewWeight,
  round2,
  topTags,
} from '../src/scoring';

const now = new Date('2026-12-10T00:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);

describe('bayesian score (BUILD_SPEC §12 example)', () => {
  it('new villa with two 5★ reviews and prior 4.3 → 4.42', () => {
    const a = aggregate(
      [
        { rating: 5, createdAt: daysAgo(3), verified: true },
        { rating: 5, createdAt: daysAgo(10), verified: true },
      ],
      now,
    );
    expect(a.weightedN).toBe(2);
    expect(round2(bayesianScore(4.3, a.weightedSum, a.weightedN))).toBe(4.42);
  });

  it('established villa (150 reviews avg 4.6) ≈ 4.58 and ranks above the new one', () => {
    const est = bayesianScore(4.3, 150 * 4.6, 150);
    const fresh = bayesianScore(4.3, 10, 2);
    expect(round2(est)).toBe(4.58);
    expect(fresh).toBeLessThan(est);
  });

  it('reviews older than 12 months weigh 0.5', () => {
    expect(reviewWeight(daysAgo(30), now)).toBe(1);
    expect(reviewWeight(daysAgo(400), now)).toBe(0.5);
    const a = aggregate([{ rating: 4, createdAt: daysAgo(400), verified: true }], now);
    expect(a.weightedN).toBe(0.5);
    expect(a.weightedSum).toBe(2);
    expect(a.n).toBe(1);
  });

  it('only verified reviews count; imported baseline is added', () => {
    const a = aggregate(
      [
        { rating: 1, createdAt: daysAgo(1), verified: false },
        { rating: 4, createdAt: daysAgo(1), verified: true },
      ],
      now,
      { n: 10, ratingSum: 45 },
    );
    expect(a).toEqual({ n: 11, ratingSum: 49, weightedN: 11, weightedSum: 49 });
  });

  it('prior = peer average, blended 50/50 with the expert score', () => {
    expect(priorFor([4.2, 4.4])).toBeCloseTo(4.3);
    expect(priorFor([4.2, 4.4], 4.7)).toBeCloseTo(4.5);
    expect(priorFor([])).toBe(4.3);
    expect(priorFor([], 5)).toBeCloseTo(4.65);
  });
});

describe('tags and flags', () => {
  it('keeps negatives in top tags', () => {
    const tags = topTags(
      [{ tag: 'Helpful staff', count: 5, positive: true }],
      [['Noisy', 'Helpful staff'], ['Noisy']],
    );
    expect(tags.find((t) => t.tag === 'Helpful staff')?.count).toBe(6);
    expect(tags.find((t) => t.tag === 'Noisy')).toEqual({ tag: 'Noisy', count: 2, positive: false });
  });

  it('tag sets and negatives', () => {
    expect(FEEDBACK_TAGS.transfer.negative).toContain('Late pickup');
    expect(isNegativeTag('Hidden costs')).toBe(true);
    expect(isNegativeTag('Great guide')).toBe(false);
    expect(feedbackServiceFor('hotel')).toBe('hotel');
    expect(feedbackServiceFor('activity')).toBe('activity');
    expect(feedbackServiceFor(null)).toBe('trip');
  });

  it('red flag after two low ratings in 30 days', () => {
    const low = (d: number) => ({ rating: 2, createdAt: daysAgo(d), verified: true });
    expect(qualityFlag({ reviews: [low(1), low(20)], score: 4.4, n: 10, now })).toBe('red');
    expect(qualityFlag({ reviews: [low(1), low(40)], score: 4.4, n: 10, now })).toBeNull();
  });

  it('remove from defaults when < 3.8 after 20+ reviews', () => {
    expect(qualityFlag({ reviews: [], score: 3.7, n: 20, now })).toBe('remove_default');
    expect(qualityFlag({ reviews: [], score: 3.7, n: 19, now })).toBeNull();
    expect(qualityFlag({ reviews: [], score: 3.8, n: 40, now })).toBeNull();
  });

  it('review card line', () => {
    expect(reviewCardLine(4.8, 2)).toBe('4.8 ★ from 2 Holiday Tribe travellers');
    expect(reviewCardLine(5, 1)).toBe('5.0 ★ from 1 Holiday Tribe traveller');
  });

  it('keyword tagging handles Hinglish', () => {
    const r = keywordTagging('Driver bahut late tha, room ganda', 2);
    expect(r.aiTags).toEqual(expect.arrayContaining(['Late pickup', 'Not clean']));
    expect(r.sentiment).toBe('neg');
    expect(keywordTagging('Loved it, Jain food was perfect', 5).sentiment).toBe('pos');
  });
});
