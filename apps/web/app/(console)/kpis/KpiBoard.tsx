'use client';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';
import { formatINR, type KpiSummary } from '@ht/shared';
import { Badge, Button, Card, Input, Label, cn } from '@/components/ui';
import { usePoll } from '@/lib/opsClient';

interface Month {
  month: string;
  trips: number;
  worryFree: number | null;
  SEV1: number;
  SEV2: number;
  SEV3: number;
  sev1MedianReply: number | null;
  attachPerTripPaise: number | null;
}
interface Dest {
  destination: string;
  trips: number;
  worryFree: number | null;
  attachPerTripPaise: number | null;
}
interface Data {
  demoData: boolean;
  demoTrips: number;
  summary: KpiSummary;
  monthly: Month[];
  byDestination: Dest[];
  destinations: string[];
  llmPrice: { inrPer1kIn: number; inrPer1kOut: number };
}

// Validated categorical slots 1–3 (light surface); contrast relief = table view under every chart.
const SERIES = { s1: '#257de0', s2: '#f47230', s3: '#00b894' };
const GRID = '#e8e2d9';
const AXIS = { fontSize: 12, fill: '#5b6b7b' };

const pct = (x: number | null, digits = 0) => (x == null ? '—' : `${(x * 100).toFixed(digits)}%`);
const num = (x: number | null, digits = 1) => (x == null ? '—' : x.toFixed(digits));
const money = (paise: number | null) => (paise == null ? '—' : formatINR(Math.round(paise / 100) * 100));
const monthLabel = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => iso(new Date(Date.now() - n * 86_400_000));

function Tile({
  label,
  value,
  sub,
  hero,
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  hero?: boolean;
}) {
  return (
    <Card className={cn('grid content-start gap-1', hero && 'border-primary')}>
      <div className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</div>
      <div className={cn('font-semibold tabular-nums', hero ? 'text-4xl' : 'text-2xl')}>{value}</div>
      {sub ? <div className="text-xs text-ink-muted">{sub}</div> : null}
    </Card>
  );
}

/** Health tile with a guardrail: status is icon + label, never colour alone. */
function Health({ label, value, ok, rule }: { label: string; value: string; ok?: boolean; rule?: string }) {
  return (
    <Card className="grid content-start gap-1">
      <div className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</div>
      <div className="text-xl font-semibold tabular-nums">{value}</div>
      {rule && ok === undefined ? <div className="text-xs text-ink-muted">Guardrail: {rule}</div> : null}
      {rule && ok !== undefined ? (
        <div className={cn('flex items-center gap-1 text-xs', ok ? 'text-success-ink' : 'text-danger')}>
          {ok ? <CheckCircle2 size={14} aria-hidden /> : <AlertTriangle size={14} aria-hidden />}
          {ok ? 'Within guardrail' : 'Over guardrail'} · {rule}
        </div>
      ) : null}
    </Card>
  );
}

function ChartCard({
  title,
  caption,
  children,
  table,
  legend,
}: {
  title: string;
  caption?: string;
  legend?: ReactNode;
  children: ReactNode;
  table: { head: string[]; rows: (string | number)[][] };
}) {
  return (
    <Card className="grid gap-2">
      <div>
        <h3 className="font-semibold">{title}</h3>
        {caption ? <p className="text-xs text-ink-muted">{caption}</p> : null}
      </div>
      {legend}
      <div className="h-56">{children}</div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-ink-muted">Show table</summary>
        <table className="mt-2 w-full text-left text-xs">
          <thead className="text-ink-muted">
            <tr>
              {table.head.map((h) => (
                <th key={h} className="py-1 pr-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <tr key={i} className="border-t border-border">
                {r.map((c, j) => (
                  <td key={j} className="py-1 pr-3 tabular-nums">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </Card>
  );
}

function Tip({
  active,
  payload,
  label,
  fmt,
}: Partial<TooltipContentProps<number, string>> & { fmt: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2 text-xs text-ink shadow-sm">
      <div className="mb-1 font-medium">
        {typeof label === 'string' && /^\d{4}-\d{2}$/.test(label) ? monthLabel(label) : label}
      </div>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden />
          <span className="text-ink-muted">{p.name}</span>
          <span className="ml-auto font-medium tabular-nums">
            {p.value == null ? '—' : fmt(Number(p.value))}
          </span>
        </div>
      ))}
    </div>
  );
}

const RANGES = [
  ['30 days', 30],
  ['90 days', 90],
  ['6 months', 183],
  ['1 year', 365],
] as const;

export function KpiBoard() {
  const [from, setFrom] = useState(daysAgo(183));
  const [to, setTo] = useState(iso(new Date()));
  const [destination, setDestination] = useState('');
  const qs = useMemo(
    () => new URLSearchParams({ from, to, destination }).toString(),
    [from, to, destination],
  );
  const { data, error } = usePoll<Data>(`/api/ops/kpis?${qs}`, 60_000);
  const s = data?.summary;
  const h = s?.health;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            KPIs {data?.demoData ? <Badge tone="warning">Demo data</Badge> : null}
          </h1>
          <p className="text-sm text-ink-muted">
            Trips by end date
            {data?.demoData ? ` · includes ${data.demoTrips} demo trips from pnpm db:seed:analytics` : ''}.
          </p>
        </div>
        {/* Filters: one row above the charts. */}
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex gap-1">
            {RANGES.map(([label, d]) => (
              <Button
                key={label}
                size="sm"
                variant={from === daysAgo(d) && to === iso(new Date()) ? 'primary' : 'secondary'}
                onClick={() => {
                  setFrom(daysAgo(d));
                  setTo(iso(new Date()));
                }}
              >
                {label}
              </Button>
            ))}
          </div>
          <div className="grid gap-1">
            <Label htmlFor="from">From</Label>
            <Input
              id="from"
              type="date"
              value={from}
              max={to}
              onChange={(e) => setFrom(e.target.value)}
              className="h-8"
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="to">To</Label>
            <Input
              id="to"
              type="date"
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
              className="h-8"
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="dest">Destination</Label>
            <select
              id="dest"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="h-8 rounded-md border border-border bg-surface px-2 text-sm"
            >
              <option value="">All</option>
              {(data?.destinations ?? []).map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </div>
        </div>
      </div>
      {error ? <Card className="text-danger">{error}</Card> : null}

      {s && h ? (
        <>
          <div className="grid gap-3 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <Tile
              hero
              label="North Star · worry-free trips"
              value={pct(s.northStar)}
              sub={`${s.worryFreeTrips} of ${s.completedTrips} completed trips rated ≥ 4 with no SEV1/SEV2 SLA breach`}
            />
            <Tile
              label="Human contacts per trip"
              value={num(s.humanContactsPerTrip, 2)}
              sub={`${s.trips} trips`}
            />
            <Tile
              label="SEV1 first human reply (median)"
              value={
                s.sev1MedianFirstReplySeconds == null ? '—' : `${Math.round(s.sev1MedianFirstReplySeconds)} s`
              }
              sub={`${s.sev1Breaches} of ${s.sev1Count} SEV1 breached the 60 s SLA`}
            />
            <Tile
              label="Attach revenue per trip"
              value={money(s.attachRevenuePerTripPaise)}
              sub="Confirmed self-serve edits + add-ons"
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Tile
              label="Repeat customers"
              value={pct(s.repeatShare)}
              sub="Lead had an earlier Holiday Tribe trip"
            />
            <Tile
              label="Came via a referral"
              value={pct(s.referralShare)}
              sub="Lead joined through Travel Circle (booked)"
            />
          </div>

          <section className="grid gap-3">
            <h2 className="font-semibold">Health</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Health label="App activation" value={pct(h.activation)} />
              <Health label="Offline pack before departure" value={pct(h.packBeforeDeparture)} />
              <Health label="Feedback response rate" value={pct(h.feedbackResponse)} />
              <Health label="Guardian saves" value={pct(h.guardianSaves)} />
              <Health
                label="Suggestion dismiss rate"
                value={pct(h.suggestionDismiss)}
                ok={h.suggestionDismiss == null ? undefined : !h.suggestionDismissOverGuardrail}
                rule="keep < 70%"
              />
              <Health label="Reviews under 4★ (honesty check)" value={pct(h.reviewsUnder4)} />
              <Health
                label="LLM cost per trip"
                value={h.llmCostPerTripInr == null ? '—' : `₹${h.llmCostPerTripInr.toFixed(2)}`}
              />
            </div>
            <p className="text-xs text-ink-muted">
              LLM cost uses ₹{data!.llmPrice.inrPer1kIn} / 1K input and ₹{data!.llmPrice.inrPer1kOut} / 1K
              output tokens (set LLM_COST_INR_PER_1K_INPUT / _OUTPUT).
            </p>
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title="Worry-free trips by month"
              caption="Share of completed trips, by trip end month"
              table={{
                head: ['Month', 'Trips', 'Worry-free'],
                rows: data!.monthly.map((m) => [monthLabel(m.month), m.trips, pct(m.worryFree)]),
              }}
            >
              <ResponsiveContainer>
                <LineChart data={data!.monthly} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis
                    dataKey="month"
                    tickFormatter={monthLabel}
                    tick={AXIS}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 1]}
                    tickFormatter={(v) => `${Math.round(v * 100)}%`}
                    tick={AXIS}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={<Tip fmt={(v) => pct(v)} />}
                    cursor={{ stroke: '#5b6b7b', strokeDasharray: '3 3' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="worryFree"
                    name="Worry-free"
                    stroke={SERIES.s1}
                    strokeWidth={2}
                    dot={{ r: 4, strokeWidth: 2, stroke: '#ffffff', fill: SERIES.s1 }}
                    activeDot={{ r: 5, strokeWidth: 2, stroke: '#ffffff' }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="Support tickets by severity"
              caption="Tickets opened on trips ending that month"
              legend={
                <Legend
                  items={[
                    ['SEV1', SERIES.s1],
                    ['SEV2', SERIES.s2],
                    ['SEV3', SERIES.s3],
                  ]}
                />
              }
              table={{
                head: ['Month', 'SEV1', 'SEV2', 'SEV3'],
                rows: data!.monthly.map((m) => [monthLabel(m.month), m.SEV1, m.SEV2, m.SEV3]),
              }}
            >
              <ResponsiveContainer>
                <BarChart data={data!.monthly} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis
                    dataKey="month"
                    tickFormatter={monthLabel}
                    tick={AXIS}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
                  <Tooltip
                    content={<Tip fmt={(v) => String(v)} />}
                    cursor={{ fill: 'rgba(18,60,90,0.06)' }}
                  />
                  <Bar
                    dataKey="SEV3"
                    name="SEV3"
                    stackId="t"
                    fill={SERIES.s3}
                    stroke="#ffffff"
                    strokeWidth={2}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="SEV2"
                    name="SEV2"
                    stackId="t"
                    fill={SERIES.s2}
                    stroke="#ffffff"
                    strokeWidth={2}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="SEV1"
                    name="SEV1"
                    stackId="t"
                    fill={SERIES.s1}
                    stroke="#ffffff"
                    strokeWidth={2}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="SEV1 median time to first human reply"
              caption="Seconds; dashed line = 60 s SLA"
              table={{
                head: ['Month', 'SEV1 tickets', 'Median reply (s)'],
                rows: data!.monthly.map((m) => [
                  monthLabel(m.month),
                  m.SEV1,
                  m.sev1MedianReply == null ? '—' : Math.round(m.sev1MedianReply),
                ]),
              }}
            >
              <ResponsiveContainer>
                <BarChart data={data!.monthly} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis
                    dataKey="month"
                    tickFormatter={monthLabel}
                    tick={AXIS}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis tick={AXIS} axisLine={false} tickLine={false} />
                  <Tooltip
                    content={<Tip fmt={(v) => `${Math.round(v)} s`} />}
                    cursor={{ fill: 'rgba(18,60,90,0.06)' }}
                  />
                  <ReferenceLine
                    y={60}
                    stroke="#5b6b7b"
                    strokeDasharray="4 4"
                    label={{ value: 'SLA 60 s', position: 'insideTopRight', fontSize: 11, fill: '#5b6b7b' }}
                  />
                  <Bar
                    dataKey="sev1MedianReply"
                    name="Median reply"
                    fill={SERIES.s1}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="Attach revenue per trip by destination"
              caption="Confirmed self-serve edits + add-ons ÷ trips"
              table={{
                head: ['Destination', 'Trips', 'Attach / trip', 'Worry-free'],
                rows: data!.byDestination.map((d) => [
                  d.destination,
                  d.trips,
                  money(d.attachPerTripPaise),
                  pct(d.worryFree),
                ]),
              }}
            >
              <ResponsiveContainer>
                <BarChart
                  layout="vertical"
                  data={data!.byDestination.map((d) => ({
                    ...d,
                    attachRupees: (d.attachPerTripPaise ?? 0) / 100,
                  }))}
                  margin={{ top: 8, right: 24, bottom: 0, left: 16 }}
                >
                  <CartesianGrid stroke={GRID} horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => `₹${Math.round(v / 1000)}k`}
                    tick={AXIS}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="destination"
                    tick={AXIS}
                    axisLine={false}
                    tickLine={false}
                    width={120}
                  />
                  <Tooltip
                    content={<Tip fmt={(v) => formatINR(Math.round(v) * 100)} />}
                    cursor={{ fill: 'rgba(18,60,90,0.06)' }}
                  />
                  <Bar
                    dataKey="attachRupees"
                    name="Attach / trip"
                    fill={SERIES.s1}
                    radius={[0, 4, 4, 0]}
                    maxBarSize={20}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </section>
        </>
      ) : !error ? (
        <Card className="text-sm text-ink-muted">Loading…</Card>
      ) : null}
      {s && s.trips === 0 ? (
        <Card className="text-sm text-ink-muted">
          No trips in this range. Run pnpm db:seed:analytics for demo data.
        </Card>
      ) : null}
    </div>
  );
}

function Legend({ items }: { items: [string, string][] }) {
  return (
    <div className="flex gap-4 text-xs text-ink-muted">
      {items.map(([name, color]) => (
        <span key={name} className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color }} aria-hidden />
          {name}
        </span>
      ))}
    </div>
  );
}
