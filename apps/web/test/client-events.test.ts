import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyticsEvents, guardianEvents, profiles } from '@ht/db';
import { PERSONAS, TRIP_IDS } from '@ht/db/seed';
import { POST as analytics } from '@/app/api/analytics/route';
import { POST as seen } from '@/app/api/guardian/[id]/seen/route';
import { POST as heartbeat } from '@/app/api/heartbeat/route';
import { getDb, getDbHandle } from '@/lib/db';
import { ctx, loginAs, req } from './helpers';

let priya: string, arjun: string;
beforeAll(async () => {
  await getDbHandle();
  [priya, arjun] = await Promise.all([loginAs('priya'), loginAs('arjun')]);
});

describe('heartbeat (DPDP: location only with consent and only in-trip)', () => {
  it('does not store location before the trip, even with consent', async () => {
    const db = await getDb();
    await db
      .update(profiles)
      .set({ locationConsent: true, lastLat: null, lastLng: null })
      .where(eq(profiles.id, PERSONAS.priya.id));
    const r = await heartbeat(
      req('/api/heartbeat', { token: priya, body: { tripId: TRIP_IDS.bali, lat: -8.5, lng: 115.2 } }),
      undefined,
    );
    expect((await r.json()).locationStored).toBe(false);
    const [p] = await db.select().from(profiles).where(eq(profiles.id, PERSONAS.priya.id));
    expect(p!.lastLat).toBeNull();
    expect(p!.lastSeenAt).not.toBeNull();
  });
  it('stores location in-trip with consent, not without', async () => {
    const db = await getDb();
    await db.update(profiles).set({ locationConsent: false }).where(eq(profiles.id, PERSONAS.arjun.id));
    let r = await heartbeat(
      req('/api/heartbeat', { token: arjun, body: { tripId: TRIP_IDS.thai, lat: 13.75, lng: 100.5 } }),
      undefined,
    );
    expect((await r.json()).locationStored).toBe(false);
    await db.update(profiles).set({ locationConsent: true }).where(eq(profiles.id, PERSONAS.arjun.id));
    r = await heartbeat(
      req('/api/heartbeat', { token: arjun, body: { tripId: TRIP_IDS.thai, lat: 13.75, lng: 100.5 } }),
      undefined,
    );
    expect((await r.json()).locationStored).toBe(true);
  });
  it('rejects non-members', async () => {
    const r = await heartbeat(
      req('/api/heartbeat', { token: priya, body: { tripId: TRIP_IDS.thai } }),
      undefined,
    );
    expect(r.status).toBe(403);
  });
});

describe('client analytics', () => {
  it('records allow-listed events', async () => {
    const r = await analytics(
      req('/api/analytics', {
        token: priya,
        body: { name: 'offline_pack_downloaded', tripId: TRIP_IDS.bali, props: { version: 3 } },
      }),
      undefined,
    );
    expect(r.status).toBe(200);
    const rows = await (
      await getDb()
    )
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.name, 'offline_pack_downloaded'));
    expect(rows.length).toBeGreaterThan(0);
  });
  it('rejects unknown event names', async () => {
    const r = await analytics(
      req('/api/analytics', { token: priya, body: { name: 'drop_tables' } }),
      undefined,
    );
    expect(r.status).toBe(400);
  });
});

describe('guardian seen', () => {
  it('marks a guardian event seen for a member only', async () => {
    const db = await getDb();
    const [ev] = await db
      .insert(guardianEvents)
      .values({ tripId: TRIP_IDS.bali, kind: 'flight_delayed', data: {} })
      .returning();
    expect(
      (await seen(req(`/api/guardian/${ev!.id}/seen`, { token: arjun, body: {} }), ctx({ id: ev!.id })))
        .status,
    ).toBe(403);
    expect(
      (await seen(req(`/api/guardian/${ev!.id}/seen`, { token: priya, body: {} }), ctx({ id: ev!.id })))
        .status,
    ).toBe(200);
    const [after] = await db.select().from(guardianEvents).where(eq(guardianEvents.id, ev!.id));
    expect(after!.seenAt).not.toBeNull();
  });
});
