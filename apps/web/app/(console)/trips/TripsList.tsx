'use client';
import Link from 'next/link';
import { Badge, Card } from '@/components/ui';
import { fmtTime, usePoll } from '@/lib/opsClient';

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
  const { data } = usePoll<{ trips: TripRow[] }>('/api/ops/trips', 10_000);
  return (
    <div>
      <h1 className="mb-3 text-xl font-semibold">Trips</h1>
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
