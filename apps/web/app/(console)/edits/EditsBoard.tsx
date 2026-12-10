'use client';
import Link from 'next/link';
import { useState } from 'react';
import { formatINR, formatINRDiff } from '@ht/shared';
import { Badge, Button, Card, Input, Label, Textarea } from '@/components/ui';
import { fmtTime, opsFetch, usePoll } from '@/lib/opsClient';

interface Row {
  edit: {
    id: string;
    tripId: string;
    kind: string;
    mode: 'self_serve' | 'agent_led';
    status: string;
    payload: { item?: string; notes?: string; note?: string };
    oldPricePaise: number | null;
    diffPaise: number | null;
    quoteExpiresAt: string | null;
    ticketId: string | null;
    reason: string | null;
    createdAt: string;
  };
  tripCode: string;
  bookingTitle: string | null;
  requesterName: string | null;
}

const STATUS_TONE: Record<string, 'warning' | 'success' | 'dangerSoft' | 'neutral' | 'primary'> = {
  draft: 'warning',
  quoted: 'primary',
  awaiting_payment: 'primary',
  pending_supplier: 'warning',
  confirmed: 'success',
  failed: 'dangerSoft',
  refunded: 'dangerSoft',
  expired: 'neutral',
  rejected: 'neutral',
};

function QuoteForm({ row, onDone }: { row: Row; onDone: () => void }) {
  const [rupees, setRupees] = useState('');
  const [note, setNote] = useState('');
  const [hours, setHours] = useState('24');
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="mt-3 grid gap-2 sm:grid-cols-[140px_1fr_110px_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        setErr(null);
        try {
          await opsFetch(`/api/ops/edits/${row.edit.id}/quote`, {
            body: {
              diffPaise: Math.round(Number(rupees) * 100),
              note: note.trim() || undefined,
              expiresInMinutes: Math.round(Number(hours) * 60),
            },
          });
          onDone();
        } catch (x) {
          setErr((x as Error).message);
        }
      }}
    >
      <div>
        <Label htmlFor={`amt-${row.edit.id}`}>Difference (₹, − for refund)</Label>
        <Input
          id={`amt-${row.edit.id}`}
          inputMode="decimal"
          value={rupees}
          onChange={(e) => setRupees(e.target.value)}
          required
        />
      </div>
      <div>
        <Label htmlFor={`note-${row.edit.id}`}>Note for the traveller</Label>
        <Textarea
          id={`note-${row.edit.id}`}
          rows={1}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="New hotel, inclusions, terms"
        />
      </div>
      <div>
        <Label htmlFor={`exp-${row.edit.id}`}>Valid for (h)</Label>
        <Input
          id={`exp-${row.edit.id}`}
          inputMode="numeric"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
      </div>
      <Button type="submit" disabled={!rupees || Number.isNaN(Number(rupees))}>
        Send quote
      </Button>
      {err && <p className="text-sm text-danger sm:col-span-4">{err}</p>}
    </form>
  );
}

export function EditsBoard() {
  const { data, refresh } = usePoll<{ edits: Row[] }>('/api/ops/edits', 5000);
  const [all, setAll] = useState(false);
  const rows = (data?.edits ?? []).filter((r) => all || r.edit.mode === 'agent_led');
  const waiting = rows.filter((r) => r.edit.mode === 'agent_led' && r.edit.status === 'draft');
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">Edit requests</h1>
        {waiting.length > 0 && <Badge tone="warning">{waiting.length} waiting for a quote</Badge>}
        <label className="ml-auto flex items-center gap-1 text-sm text-ink-muted">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Include
          self-serve
        </label>
      </div>
      {rows.map((r) => (
        <Card key={r.edit.id}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_TONE[r.edit.status] ?? 'neutral'}>{r.edit.status.replace(/_/g, ' ')}</Badge>
            <Badge tone={r.edit.mode === 'agent_led' ? 'avni' : 'neutral'}>
              {r.edit.mode.replace('_', ' ')}
            </Badge>
            <span className="font-medium">{r.edit.payload.item ?? r.edit.kind}</span>
            <span className="font-mono text-xs text-ink-muted">{r.tripCode}</span>
            <span className="text-sm text-ink-muted">by {r.requesterName ?? '—'}</span>
            <span className="ml-auto text-xs text-ink-muted">{fmtTime(r.edit.createdAt)}</span>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            Current {formatINR(r.edit.oldPricePaise ?? 0)}
            {r.edit.diffPaise != null && <> · quoted {formatINRDiff(r.edit.diffPaise)}</>}
            {r.edit.quoteExpiresAt && <> · valid until {fmtTime(r.edit.quoteExpiresAt)}</>}
            {r.edit.reason && <> · rule: {r.edit.reason.replace(/_/g, ' ')}</>}
          </p>
          {(r.edit.payload.notes || r.edit.payload.note) && (
            <p className="mt-1 text-sm">“{r.edit.payload.notes ?? r.edit.payload.note}”</p>
          )}
          <div className="mt-1 flex gap-3 text-sm">
            <Link className="text-primary" href={`/trips/${r.edit.tripId}`}>
              Trip
            </Link>
            {r.edit.ticketId && (
              <Link className="text-primary" href={`/tickets/${r.edit.ticketId}`}>
                Ticket
              </Link>
            )}
          </div>
          {r.edit.mode === 'agent_led' && ['draft', 'quoted', 'expired'].includes(r.edit.status) && (
            <QuoteForm row={r} onDone={() => void refresh()} />
          )}
        </Card>
      ))}
      {data && !rows.length && (
        <Card className="py-12 text-center text-ink-muted">No edit requests yet.</Card>
      )}
    </div>
  );
}
