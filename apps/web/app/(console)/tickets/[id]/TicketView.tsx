'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { formatINR } from '@ht/shared';
import { Badge, Button, Card, Input, Label, SevChip, StatusChip, Textarea, cn } from '@/components/ui';
import { fmtDuration, fmtTime, opsFetch, useNow, usePoll } from '@/lib/opsClient';

interface Msg {
  id: string;
  ticketId: string | null;
  sender: 'traveller' | 'avni' | 'ops' | 'system';
  senderName: string | null;
  body: string;
  toolCalls: { name: string; args?: unknown }[] | null;
  uiCards: { type: string; title?: string }[] | null;
  deliveredVia: 'app' | 'sms';
  createdAt: string;
}
interface TimelineItem {
  id: string;
  type: string;
  title: string;
  startAt: string;
  status: string;
  guardian: { kind: string; actionStatus: string }[];
}
interface TicketData {
  ticket: {
    id: string;
    severity: string;
    status: string;
    topic: string;
    channel: string;
    aiSummary: string | null;
    slaDueAt: string | null;
    slaBreached: boolean;
    firstHumanReplyAt: string | null;
    createdAt: string;
    assignedTo: string | null;
    lastKnownLat: number | null;
    lastKnownLng: number | null;
  };
  trip: { id: string; code: string; title: string; timezone: string; destinationCountry: string };
  traveller: {
    fullName: string;
    phone: string | null;
    preferredLanguage: string;
    lastSeenAt: string | null;
    lastLat: number | null;
    lastLng: number | null;
    travelCreditPaise: number;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
  } | null;
  assignee: { fullName: string } | null;
  messages: Msg[];
  sms: { id: string; direction: string; body: string; createdAt: string }[];
  timeline: {
    now: string;
    dayIndex: number | null;
    days: { dayIndex: number; date: string; items: TimelineItem[] }[];
  };
}

const TEMPLATES = [
  'Hi, this is the Holiday Tribe team. I’m looking into this right now.',
  'I’m calling you now — please keep your phone close.',
  'Your driver has been re-assigned and is on the way. I’ll share their details in a minute.',
  'Please stay where you are, somewhere safe and well lit. I’m arranging help.',
  'I’ve spoken to the hotel. They will sort it out within 15 minutes.',
  'This is sorted. Is there anything else I can help with?',
];

const SENDER_STYLE: Record<Msg['sender'], string> = {
  traveller: 'bg-surface border border-border',
  avni: 'bg-avni-soft',
  ops: 'bg-primary text-primary-text',
  system: 'bg-warning-soft text-ink',
};

export function TicketView({ id }: { id: string }) {
  const { data, error, refresh } = usePoll<TicketData>(`/api/ops/tickets/${id}`, 2000);
  const now = useNow(1000);
  const [text, setText] = useState('');
  const [viaSms, setViaSms] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [credit, setCredit] = useState('500');
  const bottom = useRef<HTMLDivElement>(null);
  const count = data?.messages.length ?? 0;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [count]);

  async function act(name: string, path: string, body: unknown = {}) {
    setBusy(name);
    setNotice(null);
    try {
      await opsFetch(path, { body });
      await refresh();
      return true;
    } catch (e) {
      setNotice((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  }

  if (error && !data) return <Card className="text-danger">{error}</Card>;
  if (!data) return <p className="text-ink-muted">Loading…</p>;
  const { ticket: t, trip, traveller } = data;
  const lat = t.lastKnownLat ?? traveller?.lastLat;
  const lng = t.lastKnownLng ?? traveller?.lastLng;
  const slaLeft = t.slaDueAt ? new Date(t.slaDueAt).getTime() - now : null;
  const today =
    data.timeline.days.find((d) => d.dayIndex === data.timeline.dayIndex) ?? data.timeline.days[0];

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="flex min-h-[70vh] flex-col">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Link href="/queue" className="text-sm text-ink-muted">
            ← Queue
          </Link>
          <SevChip severity={t.severity} />
          <StatusChip status={t.status} />
          <Badge tone="neutral">{t.channel}</Badge>
          <h1 className="text-lg font-semibold">{t.topic.replace(/_/g, ' ')}</h1>
          <span className="font-mono text-xs text-ink-muted">{trip.code}</span>
          {!t.firstHumanReplyAt && slaLeft !== null && t.status !== 'resolved' && (
            <span className={cn('ml-auto font-mono font-semibold', slaLeft < 0 ? 'text-danger' : 'text-ink')}>
              {slaLeft < 0 ? `SLA breached ${fmtDuration(-slaLeft)}` : `Reply within ${fmtDuration(slaLeft)}`}
            </span>
          )}
        </div>

        <Card className="flex-1 space-y-3 overflow-y-auto bg-bg" style={{ maxHeight: '60vh' }}>
          {data.messages.map((m) => (
            <div
              key={m.id}
              className={cn('flex', m.sender === 'traveller' ? 'justify-start' : 'justify-end')}
            >
              <div
                className={cn(
                  'max-w-[80%] rounded-lg px-3 py-2 text-sm',
                  SENDER_STYLE[m.sender],
                  !m.ticketId && 'opacity-70',
                )}
              >
                <p className="mb-0.5 text-[11px] font-semibold opacity-70">
                  {m.sender === 'traveller'
                    ? (m.senderName ?? 'Traveller')
                    : m.sender === 'avni'
                      ? 'Avni'
                      : m.sender === 'ops'
                        ? `${m.senderName ?? 'Team'} (Holiday Tribe team)`
                        : 'System'}
                  {' · '}
                  {fmtTime(m.createdAt)}
                  {m.deliveredVia === 'sms' && ' · SMS'}
                  {!m.ticketId && ' · Avni chat'}
                </p>
                {m.body && <p className="whitespace-pre-wrap">{m.body}</p>}
                {m.toolCalls?.length ? (
                  <details className="mt-1 text-xs opacity-80">
                    <summary className="cursor-pointer">{m.toolCalls.length} tool call(s)</summary>
                    <pre className="mt-1 overflow-x-auto whitespace-pre-wrap">
                      {m.toolCalls.map((c) => `${c.name}(${JSON.stringify(c.args ?? {})})`).join('\n')}
                    </pre>
                  </details>
                ) : null}
                {m.uiCards?.length ? (
                  <p className="mt-1 text-xs opacity-70">[{m.uiCards.map((c) => c.type).join(', ')}]</p>
                ) : null}
              </div>
            </div>
          ))}
          <div ref={bottom} />
        </Card>

        <form
          className="mt-3 space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim()) return;
            if (await act('reply', `/api/ops/tickets/${id}/reply`, { body: text, viaSms })) setText('');
          }}
        >
          <div className="flex flex-wrap gap-1">
            {TEMPLATES.map((tpl) => (
              <button
                type="button"
                key={tpl}
                onClick={() => setText(tpl)}
                className="rounded-full border border-border bg-surface px-2 py-1 text-xs text-ink-muted hover:text-ink"
              >
                {tpl.length > 42 ? `${tpl.slice(0, 40)}…` : tpl}
              </button>
            ))}
          </div>
          <Textarea
            rows={3}
            placeholder="Reply to the traveller (shows in their app as “Holiday Tribe team”)"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey))
                (e.currentTarget.form as HTMLFormElement).requestSubmit();
            }}
          />
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1 text-sm text-ink-muted">
              <input
                type="checkbox"
                checked={viaSms || t.channel === 'sms'}
                disabled={t.channel === 'sms'}
                onChange={(e) => setViaSms(e.target.checked)}
              />
              Also send by SMS
            </label>
            {notice && <span className="text-sm text-danger">{notice}</span>}
            <Button type="submit" className="ml-auto" disabled={busy === 'reply' || !text.trim()}>
              Send reply
            </Button>
          </div>
        </form>
      </div>

      <aside className="space-y-3">
        <Card>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant={t.assignedTo ? 'secondary' : 'danger'}
              disabled={!!busy || t.status === 'resolved'}
              onClick={() => void act('claim', `/api/ops/tickets/${id}/claim`)}
            >
              {data.assignee ? `Claimed: ${data.assignee.fullName.split(' ')[0]}` : 'Claim'}
            </Button>
            {traveller?.phone ? (
              <a
                href={`tel:${traveller.phone}`}
                className="inline-flex h-10 items-center justify-center rounded-md border border-border text-sm font-medium hover:bg-bg"
              >
                Call traveller
              </a>
            ) : (
              <Button variant="secondary" disabled>
                No phone
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={!!busy || !traveller?.phone || !text.trim()}
              title="Sends the reply box text as an SMS"
              onClick={async () => {
                if (await act('sms', `/api/ops/tickets/${id}/sms`, { body: text })) setText('');
              }}
            >
              Send SMS
            </Button>
            <Button
              variant="secondary"
              disabled={!!busy || t.status === 'resolved'}
              onClick={() => void act('resolve', `/api/ops/tickets/${id}/resolve`)}
            >
              Mark resolved
            </Button>
            <Button
              variant="danger"
              className="col-span-2"
              disabled={!!busy || t.severity === 'SEV1'}
              onClick={() => void act('escalate', `/api/ops/tickets/${id}/escalate`)}
            >
              Escalate to SEV1
            </Button>
          </div>
          <div className="mt-3 flex items-end gap-2">
            <div className="flex-1">
              <Label htmlFor="credit">Goodwill credit (₹)</Label>
              <Input
                id="credit"
                inputMode="numeric"
                value={credit}
                onChange={(e) => setCredit(e.target.value.replace(/\D/g, ''))}
              />
            </div>
            <Button
              variant="secondary"
              disabled={!!busy || !Number(credit) || !traveller}
              onClick={() =>
                void act('credit', `/api/ops/tickets/${id}/credit`, { amountPaise: Number(credit) * 100 })
              }
            >
              Give credit
            </Button>
          </div>
        </Card>

        <Card>
          <h2 className="text-sm font-semibold">AI summary</h2>
          <p className="mt-1 text-sm text-ink-muted">{t.aiSummary ?? 'No summary yet.'}</p>
        </Card>

        <Card className="space-y-1 text-sm">
          <h2 className="font-semibold">Traveller</h2>
          {traveller ? (
            <>
              <p>
                {traveller.fullName} · {traveller.preferredLanguage.toUpperCase()}
              </p>
              <p className="text-ink-muted">{traveller.phone ?? 'no phone'}</p>
              <p className="text-ink-muted">Last seen {fmtTime(traveller.lastSeenAt)}</p>
              <p className="text-ink-muted">Credit {formatINR(traveller.travelCreditPaise)}</p>
              {traveller.emergencyContactName && (
                <p className="text-ink-muted">
                  Emergency contact: {traveller.emergencyContactName} {traveller.emergencyContactPhone}
                </p>
              )}
            </>
          ) : (
            <p className="text-ink-muted">Unknown sender (SMS).</p>
          )}
          <p>
            Trip:{' '}
            <Link className="text-primary" href={`/trips/${trip.id}`}>
              {trip.title}
            </Link>
          </p>
          <p>
            Last location:{' '}
            {lat != null && lng != null ? (
              <a
                className="text-primary"
                target="_blank"
                rel="noreferrer"
                href={`https://www.google.com/maps?q=${lat},${lng}`}
              >
                {lat.toFixed(4)}, {lng.toFixed(4)} (map)
              </a>
            ) : (
              <span className="text-ink-muted">not shared</span>
            )}
          </p>
        </Card>

        {today && (
          <Card className="text-sm">
            <h2 className="font-semibold">
              Trip timeline · Day {today.dayIndex} ({today.date})
            </h2>
            <ul className="mt-2 space-y-1">
              {today.items.map((b) => (
                <li key={b.id} className="flex gap-2">
                  <span className="w-12 shrink-0 font-mono text-xs text-ink-muted">
                    {new Date(b.startAt).toLocaleTimeString('en-GB', {
                      timeZone: trip.timezone,
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <span>
                    {b.title}
                    {b.status !== 'confirmed' && (
                      <Badge tone="warning" className="ml-1">
                        {b.status}
                      </Badge>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {data.sms.length > 0 && (
          <Card className="text-sm">
            <h2 className="font-semibold">SMS on this ticket</h2>
            <ul className="mt-2 space-y-1">
              {data.sms.map((s) => (
                <li key={s.id} className="text-xs">
                  <Badge tone={s.direction === 'in' ? 'warning' : 'neutral'}>{s.direction}</Badge> {s.body}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </aside>
    </div>
  );
}
