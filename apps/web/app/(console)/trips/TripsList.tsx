'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, Button, Card } from '@/components/ui';
import { fmtTime, opsFetch, usePoll } from '@/lib/opsClient';

interface TripRow {
  id: string;
  code: string;
  title: string;
  destinationCountry: string;
  startDate: string;
  endDate: string;
  phase: string;
  dayIndex: number | null;
  visaStatus: string;
  leadName: string | null;
  openTickets: number;
  now: string;
  timezone: string;
}

export function TripsList() {
  const { data, refresh } = usePoll<{ trips: TripRow[] }>('/api/ops/trips', 10_000);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reset = async () => {
    if (!window.confirm('Reset all demo data? Tickets, edits, feedback and clocks go back to the seed.'))
      return;
    setBusy(true);
    try {
      await opsFetch('/api/ops/demo/reset', { method: 'POST', body: {} });
      setResetMsg('Demo data reset. Travellers: pull to refresh or log in again.');
      void refresh();
    } catch (e) {
      setResetMsg(e instanceof Error ? e.message : 'Reset failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Trips</h1>
        <div className="flex items-center gap-3">
          {resetMsg ? (
            <span role="status" className="text-sm text-ink-muted">
              {resetMsg}
            </span>
          ) : null}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void reset()}>
            {busy ? 'Resetting…' : 'Reset demo data'}
          </Button>
        </div>
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs text-ink-muted">
            <tr>
              <th className="px-3 py-2">Code</th>
              <th className="px-3 py-2">Trip</th>
              <th className="px-3 py-2">Lead</th>
              <th className="px-3 py-2">Dates</th>
              <th className="px-3 py-2">Phase (trip clock)</th>
              <th className="px-3 py-2">Visa</th>
              <th className="px-3 py-2">Open tickets</th>
            </tr>
          </thead>
          <tbody>
            {(data?.trips ?? []).map((t) => (
              <tr key={t.id} className="border-b border-border last:border-0">
                <td className="px-3 py-2 font-mono text-xs">{t.code}</td>
                <td className="px-3 py-2">
                  <Link className="text-primary" href={`/trips/${t.id}`}>
                    {t.title}
                  </Link>
                </td>
                <td className="px-3 py-2">{t.leadName}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {t.startDate} → {t.endDate}
                </td>
                <td className="px-3 py-2">
                  <Badge tone={t.phase === 'in_trip' ? 'success' : 'neutral'}>
                    {t.phase.replace('_', ' ')}
                  </Badge>
                  {t.dayIndex ? ` Day ${t.dayIndex}` : ''}
                  <span className="ml-1 text-xs text-ink-muted">{fmtTime(t.now, t.timezone)}</span>
                </td>
                <td className="px-3 py-2">{t.visaStatus.replace(/_/g, ' ')}</td>
                <td className="px-3 py-2">
                  {t.openTickets ? <Badge tone="dangerSoft">{t.openTickets}</Badge> : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
