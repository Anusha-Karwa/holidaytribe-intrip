'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, Button, Card, cn } from '@/components/ui';
import { ReviewCard, type ReviewCardData } from '@/components/ReviewCard';
import { fmtTime, opsFetch, usePoll } from '@/lib/opsClient';

interface Tag {
  tag: string;
  count: number;
  positive: boolean;
}
interface Item {
  id: string;
  name: string;
  type: string;
  city: string;
  priceBand: string;
  bayesScore: number | null;
  reviewCount: number;
  average: number | null;
  isNew: boolean;
  qualityFlag: 'red' | 'remove_default' | null;
  topTags: Tag[];
  expertNote: string | null;
}
interface Fb {
  id: string;
  tripId: string;
  tripCode: string;
  bookingTitle: string | null;
  stage: string;
  rating: number;
  tags: string[];
  comment: string | null;
  sentiment: 'pos' | 'neu' | 'neg' | null;
  aiTags: string[];
  aiSummary: string | null;
  ticketId: string | null;
  createdAt: string;
}
interface Referral {
  id: string;
  code: string;
  status: string;
  inviteePhone: string | null;
  referrerName: string;
  updatedAt: string;
}

const SEGMENTS = [
  ['all', 'Everyone'],
  ['kids', 'Families with kids'],
  ['couples', 'Couples'],
  ['elders', 'With elders'],
] as const;

const FACE = ['', '😣', '🙁', '😐', '🙂', '😍'];
const SENTIMENT_TONE = { pos: 'success', neu: 'neutral', neg: 'dangerSoft' } as const;

export function ReviewsBoard() {
  const { data, error } = usePoll<{ items: Item[]; recent: Fb[] }>('/api/ops/reviews', 15_000);
  const refs = usePoll<{ referrals: Referral[] }>('/api/ops/referrals', 30_000);
  const [selected, setSelected] = useState<string | null>(null);
  const [segment, setSegment] = useState<(typeof SEGMENTS)[number][0]>('all');
  const card = usePoll<ReviewCardData>(
    selected ? `/api/ops/reviews/${selected}?segment=${segment}` : null,
    30_000,
  );
  const flagged = (data?.items ?? []).filter((i) => i.qualityFlag);

  return (
    <div className="grid gap-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Reviews</h1>
          <p className="text-sm text-ink-muted">
            Bayesian scores (C = 10, prior from the same type, city and price band). Verified reviews only;
            negatives are never hidden and there are no rewards for positive reviews.
          </p>
        </div>
        {flagged.length ? <Badge tone="dangerSoft">{flagged.length} flagged</Badge> : null}
      </div>
      {error ? <Card className="text-danger">{error}</Card> : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-bg text-left text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="px-4 py-2">Supplier</th>
                <th className="px-3 py-2">Score</th>
                <th className="px-3 py-2">Reviews</th>
                <th className="px-3 py-2">Top tags</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items ?? []).map((i) => (
                <tr
                  key={i.id}
                  data-testid={`supplier-${i.id}`}
                  onClick={() => setSelected(i.id)}
                  className={cn(
                    'cursor-pointer border-t border-border hover:bg-bg',
                    i.qualityFlag === 'red' && 'bg-danger-soft hover:bg-danger-soft',
                    selected === i.id && 'outline outline-2 -outline-offset-2 outline-primary',
                  )}
                >
                  <td className="px-4 py-2">
                    <div className="font-medium">{i.name}</div>
                    <div className="text-xs text-ink-muted">
                      {i.type} · {i.city} · {i.priceBand}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {i.isNew ? <Badge tone="avni">New on Holiday Tribe</Badge> : null}
                      {i.qualityFlag === 'red' ? <Badge tone="danger">2 low ratings in 30 days</Badge> : null}
                      {i.qualityFlag === 'remove_default' ? (
                        <Badge tone="warning">Remove from Avni defaults</Badge>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-2 font-semibold tabular-nums">{i.bayesScore?.toFixed(2) ?? '—'}</td>
                  <td className="px-3 py-2 tabular-nums">
                    {i.reviewCount}
                    {i.average != null ? (
                      <span className="text-xs text-ink-muted"> · avg {i.average.toFixed(1)}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {i.topTags.slice(0, 4).map((t) => (
                        <Badge key={t.tag} tone={t.positive ? 'neutral' : 'dangerSoft'}>
                          {t.tag} {t.count}
                        </Badge>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <div className="grid content-start gap-3">
          <h2 className="font-semibold">Booking-time review card</h2>
          <div className="flex flex-wrap gap-1">
            {SEGMENTS.map(([k, label]) => (
              <Button
                key={k}
                size="sm"
                variant={segment === k ? 'primary' : 'secondary'}
                onClick={() => setSegment(k)}
              >
                {label}
              </Button>
            ))}
          </div>
          {selected && card.data ? (
            <ReviewCard data={card.data} />
          ) : (
            <Card className="text-sm text-ink-muted">Pick a supplier to preview its card.</Card>
          )}
        </div>
      </div>

      <section className="grid gap-3">
        <h2 className="font-semibold">Latest feedback</h2>
        {(data?.recent ?? []).length === 0 ? (
          <Card className="text-sm text-ink-muted">No feedback yet.</Card>
        ) : null}
        <div className="grid gap-2 md:grid-cols-2">
          {(data?.recent ?? []).map((f) => (
            <Card key={f.id} className={cn('grid gap-1', f.rating <= 2 && 'border-danger')}>
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium">
                  <span className="mr-1 text-lg" aria-label={`${f.rating} of 5`}>
                    {FACE[f.rating]}
                  </span>
                  {f.bookingTitle ?? 'Whole trip'}
                </div>
                <div className="flex items-center gap-2 text-xs text-ink-muted">
                  {f.sentiment ? <Badge tone={SENTIMENT_TONE[f.sentiment]}>{f.sentiment}</Badge> : null}
                  <Link className="underline" href={`/trips/${f.tripId}`}>
                    {f.tripCode}
                  </Link>
                  {fmtTime(f.createdAt)}
                </div>
              </div>
              {f.tags.length ? (
                <div className="flex flex-wrap gap-1">
                  {f.tags.map((t) => (
                    <Badge key={t}>{t}</Badge>
                  ))}
                </div>
              ) : null}
              {f.comment ? <p className="text-sm">“{f.comment}”</p> : null}
              {f.aiTags.length ? (
                <p className="text-xs text-avni-ink">AI tags: {f.aiTags.join(', ')}</p>
              ) : null}
              {f.ticketId ? (
                <Link className="text-xs text-primary underline" href={`/tickets/${f.ticketId}`}>
                  Fix-it ticket opened
                </Link>
              ) : null}
            </Card>
          ))}
        </div>
      </section>

      <section className="grid gap-3">
        <h2 className="font-semibold">Travel Circle referrals</h2>
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-bg text-left text-xs uppercase tracking-wide text-ink-muted">
              <tr>
                <th className="px-4 py-2">Referrer</th>
                <th className="px-3 py-2">Friend</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Updated</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {(refs.data?.referrals ?? []).map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-4 py-2">
                    {r.referrerName} <span className="text-xs text-ink-muted">({r.code})</span>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{r.inviteePhone}</td>
                  <td className="px-3 py-2">
                    <Badge tone={r.status === 'rewarded' ? 'success' : 'neutral'}>
                      {r.status.replace('_', ' ')}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-ink-muted">{fmtTime(r.updatedAt)}</td>
                  <td className="px-3 py-2 text-right">
                    {r.status === 'signed_up' || r.status === 'shared' ? (
                      <Button
                        size="sm"
                        onClick={async () => {
                          await opsFetch(`/api/ops/referrals/${r.id}/booked`, { body: {} });
                          await refs.refresh();
                        }}
                      >
                        Mark booked (+₹1,500)
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {(refs.data?.referrals ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-ink-muted">
                    No sign-ups yet. Friends sign up at /r/&lt;code&gt;.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Card>
      </section>
    </div>
  );
}
