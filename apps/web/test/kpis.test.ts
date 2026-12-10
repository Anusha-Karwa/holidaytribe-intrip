import { beforeAll, describe, expect, it } from 'vitest';
import { clearAnalyticsSeed, seedAnalytics } from '@ht/db/seed';
import { GET as kpis } from '@/app/api/ops/kpis/route';
import { POST as demoReset } from '@/app/api/ops/demo/reset/route';
import { GET as opsTrips } from '@/app/api/ops/trips/route';
import { getDbHandle } from '@/lib/db';
import { loginAs, req } from './helpers';

let ops: string, priya: string;
const NOW = new Date('2026-12-10T06:00:00Z');

beforeAll(async () => {
  const h = await getDbHandle();
  [ops, priya] = await Promise.all([loginAs('ops'), loginAs('priya')]);
  await seedAnalytics(h, { now: NOW });
});

const get = (q: string, token = ops) => kpis(req(`/api/ops/kpis${q}`, { token }), undefined);

describe('/api/ops/kpis', () => {
  it('is ops-only', async () => {
    expect((await get('', priya)).status).toBe(403);
  });

  it('returns the North Star, KPIs and series from the demo data', async () => {
    const res = await get('?from=2026-06-10&to=2026-12-10');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.demoData).toBe(true);
    expect(body.demoTrips).toBeGreaterThan(50);
    const s = body.summary;
    expect(s.completedTrips).toBeGreaterThan(50);
    expect(s.northStar).toBeGreaterThan(0);
    expect(s.northStar).toBeLessThanOrEqual(1);
    expect(s.health.suggestionDismiss).not.toBeNull();
    expect(body.monthly.length).toBeGreaterThanOrEqual(6);
    expect(body.destinations).toContain('United Arab Emirates');
    expect(body.destinations).not.toContain('UAE');
  });

  it('filters by destination and rejects bad dates', async () => {
    const all = await (await get('')).json();
    const bali = await (await get('?destination=Indonesia')).json();
    expect(bali.byDestination.every((d: { destination: string }) => d.destination === 'Indonesia')).toBe(
      true,
    );
    expect(bali.summary.completedTrips).toBeLessThan(all.summary.completedTrips);
    expect((await get('?from=10-06-2026')).status).toBe(400);
  });

  it('keeps demo trips out of the working trips list', async () => {
    const list = await (await opsTrips(req('/api/ops/trips', { token: ops }), undefined)).json();
    const codes: string[] = (list.trips ?? list).map((t: { code: string }) => t.code);
    expect(codes.some((c) => c.startsWith('HT-DEMO-'))).toBe(false);
    await clearAnalyticsSeed(await getDbHandle());
    expect((await (await get('')).json()).demoData).toBe(false);
  });
});

describe('/api/ops/demo/reset', () => {
  it('is ops-only and re-seeds demo + analytics data', async () => {
    expect((await demoReset(req('/api/ops/demo/reset', { token: priya, body: {} }), undefined)).status).toBe(
      403,
    );
    const res = await demoReset(req('/api/ops/demo/reset', { token: ops, body: {} }), undefined);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, analyticsTrips: 120 });
    expect((await (await get('')).json()).demoData).toBe(true);
    // Fixed persona ids: existing tokens still work after a reset.
    expect((await get('')).status).toBe(200);
  });
});
