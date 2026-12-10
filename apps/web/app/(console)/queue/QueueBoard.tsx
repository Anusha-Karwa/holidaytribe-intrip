'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Button, Card, SevChip, StatusChip, cn } from '@/components/ui';
import { beep, fmtDuration, opsFetch, useNow, usePoll } from '@/lib/opsClient';

export interface QueueRow {
  id: string;
  severity: 'SEV1' | 'SEV2' | 'SEV3' | 'SEV4';
  status: string;
  topic: string;
  channel: string;
  aiSummary: string | null;
  slaDueAt: string | null;
  slaBreached: boolean;
  firstHumanReplyAt: string | null;
  createdAt: string;
  resolvedAt: string | null;
  tripId: string;
  tripCode: string;
  travellerName: string | null;
  assignedTo: string | null;
  assigneeName: string | null;
  lastMessageAt: string | null;
  waitingSince: string | null;
}

const SEVS = ['SEV1', 'SEV2', 'SEV3', 'SEV4'] as const;
const GROUP_LABEL = {
  SEV1: 'SEV1 · emergencies (60 s)',
  SEV2: 'SEV2 · urgent (10 min)',
  SEV3: 'SEV3 · normal (2 h)',
  SEV4: 'SEV4 · info',
};

/** An SEV1 nobody has claimed or answered yet: sound + flashing border + red banner. */
export const isAlarming = (r: QueueRow) =>
  r.severity === 'SEV1' && r.status !== 'resolved' && !r.assignedTo && !r.firstHumanReplyAt;

export function SlaTimer({ row, now, offset }: { row: QueueRow; now: number; offset: number }) {
  if (row.status === 'resolved') return <span className="text-ink-muted">done</span>;
  if (row.firstHumanReplyAt) {
    const took = new Date(row.firstHumanReplyAt).getTime() - new Date(row.createdAt).getTime();
    return (
      <span className={cn('text-success-ink', row.slaBreached && 'text-warning-ink')}>
        replied in {fmtDuration(took)}
      </span>
    );
  }
  if (!row.slaDueAt) return <span className="text-ink-muted">—</span>;
  const left = new Date(row.slaDueAt).getTime() - (now + offset);
  return (
    <span
      className={cn(
        'font-mono font-semibold tabular-nums',
        left < 0 ? 'text-danger' : left < 20_000 ? 'text-warning-ink' : 'text-ink',
      )}
    >
      {left < 0 ? `breached ${fmtDuration(-left)}` : fmtDuration(left)}
    </span>
  );
}

export function QueueBoard() {
  const { data, error, refresh } = usePoll<{ tickets: QueueRow[]; serverTime: string }>(
    '/api/ops/queue',
    2000,
  );
  const now = useNow(500);
  const [offset, setOffset] = useState(0);
  const [sound, setSound] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const lastBeep = useRef(0);

  useEffect(() => {
    if (data) setOffset(new Date(data.serverTime).getTime() - Date.now());
  }, [data]);
  useEffect(() => {
    setSound(localStorage.getItem('ht-ops-sound') === 'on');
  }, []);

  const rows = useMemo(
    () => (data?.tickets ?? []).filter((r) => showResolved || r.status !== 'resolved'),
    [data, showResolved],
  );
  const alarming = rows.filter(isAlarming);

  // Beep every 3 s while an unclaimed SEV1 exists.
  useEffect(() => {
    if (sound && alarming.length && now - lastBeep.current > 3000) {
      lastBeep.current = now;
      beep();
    }
  }, [sound, alarming.length, now]);

  async function claim(id: string) {
    await opsFetch(`/api/ops/tickets/${id}/claim`, { body: {} });
    window.location.href = `/tickets/${id}`;
  }

  return (
    <div className="space-y-4">
      {alarming.length > 0 && (
        <div role="alert" className="ht-flash flex items-center gap-4 rounded-lg bg-danger p-4 text-white">
          <span className="text-lg font-bold">{alarming.length} SEV1 waiting — claim within 60 seconds</span>
          <div className="ml-auto flex gap-2">
            {alarming.slice(0, 3).map((r) => (
              <Button key={r.id} variant="secondary" size="sm" onClick={() => void claim(r.id)}>
                Claim {r.tripCode} · {r.topic.replace(/_/g, ' ')}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">Support queue</h1>
        <Badge tone="neutral">{rows.filter((r) => r.status !== 'resolved').length} open</Badge>
        {error && <Badge tone="dangerSoft">Connection problem: {error}</Badge>}
        <div className="ml-auto flex items-center gap-2">
          <label className="flex items-center gap-1 text-sm text-ink-muted">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(e) => setShowResolved(e.target.checked)}
            />
            Show resolved (2 h)
          </label>
          <Button
            variant={sound ? 'secondary' : 'avni'}
            size="sm"
            onClick={() => {
              const next = !sound;
              setSound(next);
              localStorage.setItem('ht-ops-sound', next ? 'on' : 'off');
              if (next) beep();
            }}
          >
            {sound ? 'Sound on' : 'Turn on SEV1 sound'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void refresh()}>
            Refresh
          </Button>
        </div>
      </div>

      {SEVS.map((sev) => {
        const group = rows.filter((r) => r.severity === sev);
        if (!group.length) return null;
        return (
          <section key={sev}>
            <h2 className="mb-2 text-sm font-semibold text-ink-muted">{GROUP_LABEL[sev]}</h2>
            <Card className="overflow-x-auto p-0">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs text-ink-muted">
                  <tr>
                    <th className="px-3 py-2">Sev</th>
                    <th className="px-3 py-2">SLA</th>
                    <th className="px-3 py-2">Trip</th>
                    <th className="px-3 py-2">Traveller</th>
                    <th className="px-3 py-2">Topic</th>
                    <th className="px-3 py-2">Channel</th>
                    <th className="px-3 py-2">Waiting</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Assignee</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {group.map((r) => (
                    <tr
                      key={r.id}
                      data-testid={`ticket-row-${r.id}`}
                      className={cn(
                        'border-b border-border last:border-0 hover:bg-bg',
                        isAlarming(r) && 'ht-flash-border bg-danger-soft',
                        r.status === 'resolved' && 'opacity-60',
                      )}
                    >
                      <td className="px-3 py-2">
                        <SevChip severity={r.severity} />
                      </td>
                      <td className="px-3 py-2">
                        <SlaTimer row={r} now={now} offset={offset} />
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{r.tripCode}</td>
                      <td className="px-3 py-2">{r.travellerName ?? 'Unknown (SMS)'}</td>
                      <td className="px-3 py-2">
                        <Link
                          className="text-primary underline-offset-2 hover:underline"
                          href={`/tickets/${r.id}`}
                        >
                          {r.topic.replace(/_/g, ' ')}
                        </Link>
                        {r.aiSummary && (
                          <p className="max-w-xs truncate text-xs text-ink-muted">{r.aiSummary}</p>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={r.channel === 'sms' || r.channel === 'sos' ? 'warning' : 'neutral'}>
                          {r.channel}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 tabular-nums text-ink-muted">
                        {r.waitingSince
                          ? fmtDuration(now + offset - new Date(r.waitingSince).getTime())
                          : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <StatusChip status={r.status} />
                      </td>
                      <td className="px-3 py-2">
                        {r.assigneeName ?? <span className="text-ink-muted">—</span>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {!r.assignedTo && r.status !== 'resolved' ? (
                          <Button
                            size="sm"
                            variant={r.severity === 'SEV1' ? 'danger' : 'primary'}
                            onClick={() => void claim(r.id)}
                          >
                            Claim
                          </Button>
                        ) : (
                          <Link href={`/tickets/${r.id}`} className="text-sm text-primary">
                            Open
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </section>
        );
      })}
      {data && rows.length === 0 && (
        <Card className="py-12 text-center text-ink-muted">All quiet. No open tickets right now.</Card>
      )}
    </div>
  );
}
