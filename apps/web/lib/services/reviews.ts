import { asc, desc, eq } from 'drizzle-orm';
import { supplierItems, type Db } from '@ht/db';
import { reviewCardLine } from '@ht/shared';
import { notFound } from '../http';
import { listFeedback } from './feedback';

export const SEGMENTS = ['all', 'kids', 'couples', 'elders'] as const;
export type Segment = (typeof SEGMENTS)[number];

/** Supplier list for Ops `/reviews`: score, count, flags (red = 2 low ratings in 30 days). */
export async function listSupplierReviews(db: Db) {
  const items = await db
    .select()
    .from(supplierItems)
    .orderBy(asc(supplierItems.destinationCity), desc(supplierItems.bayesScore));
  const recent = await listFeedback(db, { limit: 50 });
  return {
    items: items.map((i) => ({
      id: i.id,
      name: i.name,
      type: i.type,
      city: i.destinationCity,
      priceBand: i.priceBand,
      bayesScore: i.bayesScore,
      reviewCount: i.reviewCount,
      average: i.reviewCount ? i.ratingSum / i.reviewCount : null,
      isNew: i.isNew,
      qualityFlag: i.qualityFlag,
      topTags: i.topTags,
      expertNote: i.expertNote,
    })),
    recent,
  };
}

/**
 * Booking-time review card (§12): "4.8 ★ from 2 Holiday Tribe travellers" + New badge + expert note +
 * top tags with counts incl. negatives. "Travellers like you" narrows to app reviews from similar groups.
 */
export async function reviewCard(db: Db, itemId: string, segment: Segment = 'all') {
  const [i] = await db.select().from(supplierItems).where(eq(supplierItems.id, itemId)).limit(1);
  if (!i) throw notFound('Supplier not found.');
  const fb = await listFeedback(db, { supplierItemId: itemId, limit: 500 });
  const scored = fb.filter((f) => !(f.stage === 'quick' && f.tags.includes('Not really')));
  const inSegment = scored.filter((f) =>
    segment === 'kids'
      ? f.hasKids
      : segment === 'elders'
        ? f.hasElders
        : segment === 'couples'
          ? !!f.occasion && !f.hasKids
          : true,
  );
  let n = i.reviewCount;
  let avg = n ? i.ratingSum / n : 0;
  let tags = i.topTags;
  if (segment !== 'all') {
    n = inSegment.length;
    avg = n ? inSegment.reduce((a, f) => a + f.rating, 0) / n : 0;
    const counts = new Map<string, number>();
    for (const f of inSegment) for (const t of f.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    tags = i.topTags.map((t) => ({ ...t, count: counts.get(t.tag) ?? 0 })).filter((t) => t.count > 0);
  }
  return {
    id: i.id,
    name: i.name,
    segment,
    line: reviewCardLine(avg, n),
    average: n ? Math.round(avg * 10) / 10 : null,
    count: n,
    bayesScore: i.bayesScore,
    isNew: i.isNew,
    expertNote: i.expertNote,
    topTags: tags,
    qualityFlag: i.qualityFlag,
    reviews: inSegment.slice(0, 20).map((f) => ({
      id: f.id,
      rating: f.rating,
      tags: f.tags,
      comment: f.comment,
      sentiment: f.sentiment,
      createdAt: f.createdAt,
    })),
  };
}
