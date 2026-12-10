'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Badge, Button, Card, Input, Label, Textarea } from '@/components/ui';
import { fmtTime, opsFetch, usePoll } from '@/lib/opsClient';

interface Sms {
  id: string;
  direction: 'in' | 'out';
  phone: string;
  body: string;
  ticketId: string | null;
  createdAt: string;
}

const EXAMPLES = [
  {
    label: 'Formatted (offline Help)',
    from: '+919810000001',
    body: 'HT HT-BALI-2412 | stuck | SEV1 | Loc -8.7467,115.1668 | driver nahi aaya | Ph +919810000001',
  },
  { label: 'Free text', from: '+919810000001', body: 'Hotel room AC not working, please help' },
  { label: 'Unknown number', from: '+15550001111', body: 'help' },
];

export function SmsPage() {
  const { data, refresh } = usePoll<{ sms: Sms[] }>('/api/ops/sms', 3000);
  const [from, setFrom] = useState(EXAMPLES[0]!.from);
  const [body, setBody] = useState(EXAMPLES[0]!.body);
  const [result, setResult] = useState<string | null>(null);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <div>
        <h1 className="mb-3 text-xl font-semibold">SMS log</h1>
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2">Time</th>
                <th className="px-3 py-2">Dir</th>
                <th className="px-3 py-2">Phone</th>
                <th className="px-3 py-2">Message</th>
                <th className="px-3 py-2">Ticket</th>
              </tr>
            </thead>
            <tbody>
              {(data?.sms ?? []).map((s) => (
                <tr key={s.id} className="border-b border-border last:border-0 align-top">
                  <td className="whitespace-nowrap px-3 py-2 text-ink-muted">{fmtTime(s.createdAt)}</td>
                  <td className="px-3 py-2">
                    <Badge tone={s.direction === 'in' ? 'warning' : 'neutral'}>{s.direction}</Badge>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{s.phone}</td>
                  <td className="px-3 py-2">{s.body}</td>
                  <td className="px-3 py-2">
                    {s.ticketId ? (
                      <Link className="text-primary" href={`/tickets/${s.ticketId}`}>
                        open
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
              {data && !data.sms.length && (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-ink-muted">
                    No SMS yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>
      <Card className="h-fit space-y-3">
        <h2 className="font-semibold">Simulate inbound SMS</h2>
        <p className="text-xs text-ink-muted">Goes through the same path as the SMS webhook.</p>
        <div className="flex flex-wrap gap-1">
          {EXAMPLES.map((e) => (
            <button
              key={e.label}
              type="button"
              className="rounded-full border border-border px-2 py-1 text-xs text-ink-muted hover:text-ink"
              onClick={() => {
                setFrom(e.from);
                setBody(e.body);
              }}
            >
              {e.label}
            </button>
          ))}
        </div>
        <div>
          <Label htmlFor="from">From</Label>
          <Input id="from" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="body">Message</Label>
          <Textarea id="body" rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <Button
          className="w-full"
          onClick={async () => {
            try {
              const r = await opsFetch<{
                matched: boolean;
                ticketId: string | null;
                severity: string | null;
                created: boolean;
              }>('/api/ops/sms/simulate', { body: { from, body } });
              setResult(
                r.matched
                  ? `${r.created ? 'Created' : 'Updated'} ${r.severity} ticket.`
                  : 'No trip found for this number. A reply asking for the trip code was sent.',
              );
              await refresh();
              if (r.ticketId) window.location.href = `/tickets/${r.ticketId}`;
            } catch (e) {
              setResult((e as Error).message);
            }
          }}
        >
          Send to inbound
        </Button>
        {result && <p className="text-sm text-ink-muted">{result}</p>}
      </Card>
    </div>
  );
}
