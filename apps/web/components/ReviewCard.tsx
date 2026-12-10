import { Badge, Card } from './ui';

export interface ReviewCardData {
  id: string;
  name: string;
  segment: string;
  line: string;
  average: number | null;
  count: number;
  bayesScore: number | null;
  isNew: boolean;
  expertNote: string | null;
  topTags: { tag: string; count: number; positive: boolean }[];
  reviews: { id: string; rating: number; tags: string[]; comment: string | null }[];
}

/** Embeddable booking-time review card (§12). Shows negatives with counts; never hides them. */
export function ReviewCard({ data }: { data: ReviewCardData }) {
  return (
    <Card className="grid gap-3" data-testid="review-card">
      <div>
        <div className="font-semibold">{data.name}</div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-lg font-semibold">{data.line}</span>
          {data.isNew ? <Badge tone="avni">New on Holiday Tribe</Badge> : null}
        </div>
        {data.bayesScore != null ? (
          <div className="text-xs text-ink-muted">Ranking score {data.bayesScore.toFixed(2)}</div>
        ) : null}
      </div>
      {data.expertNote ? (
        <p className="rounded-md bg-avni-soft p-2 text-sm">
          <span className="font-medium">Our expert says: </span>
          {data.expertNote}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-1">
        {data.topTags.map((t) => (
          <Badge key={t.tag} tone={t.positive ? 'success' : 'dangerSoft'}>
            {t.positive ? '' : '⚠ '}
            {t.tag} · {t.count}
          </Badge>
        ))}
      </div>
      {data.reviews.slice(0, 3).map((r) =>
        r.comment ? (
          <p key={r.id} className="text-sm text-ink-muted">
            {'★'.repeat(r.rating)} “{r.comment}”
          </p>
        ) : null,
      )}
    </Card>
  );
}
