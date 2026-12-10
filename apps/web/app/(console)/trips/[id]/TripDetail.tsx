'use client';
import Link from 'next/link';
import { useState } from 'react';
import { DEMO_PRESETS, VISA_STATUSES, formatINR } from '@ht/shared';
import { Badge, Button, Card, SevChip, StatusChip } from '@/components/ui';
import { fmtTime, opsFetch, usePoll } from '@/lib/opsClient';

interface Detail {
  trip: {
    id: string;
    code: string;
    title: string;
    destinationCountry: string;
    destinationCities: string[];
    startDate: string;
    endDate: string;
    timezone: string;
    phase: string;
    dayIndex: number | null;
    visaStatus: string;
    visaType: string | null;
    totalPricePaise: number;
  };
  members: { id: string; name: string; role: string; ageGroup: string; relation: string | null }[];
  bookings: {
    id: string;
    type: string;
    title: string;
    startAt: string;
    status: string;
    dayIndex: number;
    supplierName?: string | null;
  }[];
  tickets: { id: string; severity: string; status: string; topic: string; createdAt: string }[];
  edits: {
    id: string;
    kind: string;
    mode: string;
    status: string;
    diffPaise: number | null;
    createdAt: string;
  }[];
  feedback: { id: string; rating: number; createdAt: string }[];
  now: string;
  demoMode: boolean;
}

const PRESET_LABEL: Record<string, string> = {
  'day-14': '14 days before',
  'day-1': 'Day before',
  arrival: 'Arrival',
  'day3-1400': 'Day 3, 14:00',
  'after-return': 'After return',
};

export function TripDetail({ id }: { id: string }) {
  const { data, refresh } = usePoll<Detail>(`/api/ops/trips/${id}`, 5000);
  const [msg, setMsg] = useState<string | null>(null);

  async function post(path: string, body: unknown, done: string) {
    try {
      await opsFetch(path, { body });
      setMsg(done);
      await refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  if (!data) return <p className="text-ink-muted">Loading…</p>;
  const { trip } = data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/trips" className="text-sm text-ink-muted">
          ← Trips
        </Link>
        <h1 className="text-xl font-semibold">{trip.title}</h1>
        <span className="font-mono text-xs text-ink-muted">{trip.code}</span>
        <Badge tone={trip.phase === 'in_trip' ? 'success' : 'neutral'}>
          {trip.phase.replace('_', ' ')}
          {trip.dayIndex ? ` · Day ${trip.dayIndex}` : ''}
        </Badge>
        <span className="text-sm text-ink-muted">Trip clock: {fmtTime(data.now, trip.timezone)} (local)</span>
        {msg && <span className="ml-auto text-sm text-ink-muted">{msg}</span>}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-3">
          <h2 className="font-semibold">Visa status</h2>
          <p className="text-sm text-ink-muted">
            {trip.destinationCountry} {trip.visaType ? `· ${trip.visaType}` : ''}
          </p>
          <div className="flex flex-wrap gap-1">
            {VISA_STATUSES.map((s) => (
              <Button
                key={s}
                size="sm"
                variant={trip.visaStatus === s ? 'primary' : 'secondary'}
                onClick={() =>
                  void post(
                    `/api/ops/trips/${id}/visa`,
                    { status: s },
                    `Visa set to ${s.replace(/_/g, ' ')}; travellers notified.`,
                  )
                }
              >
                {s.replace(/_/g, ' ')}
              </Button>
            ))}
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-semibold">Demo clock</h2>
          {data.demoMode ? (
            <div className="flex flex-wrap gap-1">
              {DEMO_PRESETS.map((p) => (
                <Button
                  key={p}
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void post(
                      `/api/ops/trips/${id}/demo-clock`,
                      { preset: p },
                      `Clock moved: ${PRESET_LABEL[p] ?? p}.`,
                    )
                  }
                >
                  {PRESET_LABEL[p] ?? p}
                </Button>
              ))}
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void post(`/api/ops/trips/${id}/demo-clock`, { reset: true }, 'Clock reset to real time.')
                }
              >
                Real time
              </Button>
            </div>
          ) : (
            <p className="text-sm text-ink-muted">Turn on DEMO_MODE to use the demo clock.</p>
          )}
        </Card>

        <Card id="guardian" className="space-y-2">
          <h2 className="font-semibold">Guardian simulator</h2>
          <GuardianSlot
            tripId={id}
            bookings={data.bookings}
            onDone={(m) => {
              setMsg(m);
              void refresh();
            }}
          />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-semibold">Members</h2>
          <ul className="text-sm">
            {data.members.map((m) => (
              <li key={m.id}>
                {m.name}{' '}
                <span className="text-ink-muted">
                  · {m.role.replace('_', ' ')} · {m.ageGroup}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-ink-muted">Trip value {formatINR(trip.totalPricePaise)}</p>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Tickets</h2>
          <ul className="space-y-1 text-sm">
            {data.tickets.map((t) => (
              <li key={t.id} className="flex items-center gap-2">
                <SevChip severity={t.severity} />
                <Link className="text-primary" href={`/tickets/${t.id}`}>
                  {t.topic.replace(/_/g, ' ')}
                </Link>
                <StatusChip status={t.status} />
                <span className="ml-auto text-xs text-ink-muted">{fmtTime(t.createdAt)}</span>
              </li>
            ))}
            {!data.tickets.length && <li className="text-ink-muted">None.</li>}
          </ul>
        </Card>
      </div>

      <Card className="overflow-x-auto p-0">
        <h2 className="px-4 pt-4 font-semibold">Bookings</h2>
        <table className="mt-2 w-full text-sm">
          <tbody>
            {data.bookings.map((b) => (
              <tr key={b.id} className="border-t border-border">
                <td className="px-3 py-2 text-ink-muted">Day {b.dayIndex}</td>
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">
                  {fmtTime(b.startAt, trip.timezone)}
                </td>
                <td className="px-3 py-2">{b.type}</td>
                <td className="px-3 py-2">{b.title}</td>
                <td className="px-3 py-2">
                  <Badge
                    tone={
                      b.status === 'confirmed'
                        ? 'success'
                        : b.status === 'cancelled'
                          ? 'dangerSoft'
                          : 'warning'
                    }
                  >
                    {b.status}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-semibold">Edits</h2>
          <ul className="space-y-1 text-sm">
            {data.edits.map((e) => (
              <li key={e.id}>
                {e.kind.replace(/_/g, ' ')} · {e.mode.replace('_', ' ')} · <Badge>{e.status}</Badge>
                {e.diffPaise != null && <span className="ml-1">{formatINR(Math.abs(e.diffPaise))}</span>}
              </li>
            ))}
            {!data.edits.length && <li className="text-ink-muted">None.</li>}
          </ul>
        </Card>
        <Card>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="font-semibold">Feedback</h2>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void post(
                  `/api/ops/trips/${id}/feedback-run`,
                  {},
                  'Feedback asks sent where the rules allow.',
                )
              }
            >
              Run feedback asks
            </Button>
          </div>
          <ul className="text-sm">
            {data.feedback.map((f) => (
              <li key={f.id}>
                {'★'.repeat(f.rating)}
                <span className="text-ink-muted">{'★'.repeat(5 - f.rating)}</span>{' '}
                <span className="text-xs text-ink-muted">{fmtTime(f.createdAt)}</span>
              </li>
            ))}
            {!data.feedback.length && <li className="text-ink-muted">None yet.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}

const SIM = [
  { action: 'delay_arrival', label: 'Delay arrival flight by 130 min', body: { minutes: 130 } },
  { action: 'cancel_return', label: 'Cancel return flight' },
  { action: 'driver_not_checked_in', label: 'Driver not checked in' },
  { action: 'rain_tomorrow', label: 'Rain tomorrow' },
  { action: 'run', label: 'Run Guardian now' },
  { action: 'reset', label: 'Reset' },
] as const;

/** Ops Guardian simulator (BUILD_SPEC §11). */
function GuardianSlot({
  tripId,
  onDone,
}: {
  tripId: string;
  bookings: Detail['bookings'];
  onDone: (m: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<{ kind: string; travellerMessage: string | null; actionStatus: string }[]>(
    [],
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {SIM.map((s) => (
          <Button
            key={s.action}
            size="sm"
            variant={s.action === 'reset' ? 'ghost' : s.action === 'run' ? 'primary' : 'secondary'}
            disabled={!!busy}
            onClick={async () => {
              setBusy(s.action);
              try {
                const r = await opsFetch<{ events: typeof last }>(
                  `/api/ops/trips/${tripId}/guardian-simulate`,
                  {
                    body: { action: s.action, ...('body' in s ? s.body : {}) },
                  },
                );
                setLast(r.events);
                onDone(
                  s.action === 'reset'
                    ? 'Guardian reset: pickups restored, events cleared.'
                    : `${s.label}: ${r.events.length} Guardian event(s).`,
                );
              } catch (e) {
                onDone((e as Error).message);
              } finally {
                setBusy(null);
              }
            }}
          >
            {s.label}
          </Button>
        ))}
      </div>
      {last.map((e, i) => (
        <p key={i} className="rounded-md bg-bg p-2 text-xs">
          <Badge tone={e.actionStatus === 'auto_done' ? 'success' : 'warning'}>
            {e.kind.replace(/_/g, ' ')}
          </Badge>{' '}
          {e.travellerMessage}
        </p>
      ))}
    </div>
  );
}
