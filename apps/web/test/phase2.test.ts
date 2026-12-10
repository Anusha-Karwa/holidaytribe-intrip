import { beforeAll, describe, expect, it } from 'vitest';
import { TRIP_IDS } from '@ht/db/seed';
import { POST as demoClock } from '@/app/api/demo/clock/route';
import { POST as markRead, GET as listNotifications } from '@/app/api/notifications/route';
import { GET as listDocs, POST as uploadDoc } from '@/app/api/trips/[id]/documents/route';
import { GET as home } from '@/app/api/trips/[id]/home/route';
import { POST as invite } from '@/app/api/trips/[id]/members/route';
import { GET as pack } from '@/app/api/trips/[id]/pack/route';
import { GET as timeline } from '@/app/api/trips/[id]/timeline/route';
import { adapters } from '@/lib/adapters';
import { getDbHandle } from '@/lib/db';
import { PERSONAS } from '@ht/db/seed';
import { BASE, ctx, loginAs, req } from './helpers';

let priya: string, rohit: string;
const bali = ctx({ id: TRIP_IDS.bali });

beforeAll(async () => {
  await getDbHandle();
  [priya, rohit] = await Promise.all([loginAs('priya'), loginAs('rohit')]);
});

describe('trip pack', () => {
  it('contains bookings with signed voucher URLs, kit and no member phones', async () => {
    const res = await pack(req(`/api/trips/${TRIP_IDS.bali}/pack`, { token: priya }), bali);
    const p = await res.json();
    expect(p.version).toBeGreaterThan(0);
    expect(p.bookings).toHaveLength(12);
    expect(p.bookings[0].voucherUrl).toMatch(/^\/api\/files\/.+sig=/);
    expect(p.kit.some((k: { section: string }) => k.section === 'emergency')).toBe(true);
    expect(
      p.kit.some((k: { section: string; city: string }) => k.section === 'food' && k.city === 'Ubud'),
    ).toBe(true);
    expect(JSON.stringify(p.members)).not.toContain('+9198');
    expect(p.addons.length).toBeGreaterThan(0);
  });
  it('returns upToDate when the version matches', async () => {
    const p = await (await pack(req(`/api/trips/${TRIP_IDS.bali}/pack`, { token: priya }), bali)).json();
    const again = await (
      await pack(req(`/api/trips/${TRIP_IDS.bali}/pack?version=${p.version}`, { token: priya }), bali)
    ).json();
    expect(again).toEqual({ upToDate: true, version: p.version });
  });
});

describe('demo clock moves Priya through all three phases', () => {
  it.each([
    ['day-14', 'pre_trip'],
    ['arrival', 'in_trip'],
    ['day3-1400', 'in_trip'],
    ['after-return', 'post_trip'],
  ] as const)('%s → %s', async (preset, phase) => {
    const r = await demoClock(
      req('/api/demo/clock', { token: priya, body: { tripId: TRIP_IDS.bali, preset } }),
      undefined,
    );
    expect((await r.json()).phase).toBe(phase);
    adapters(); // weather falls back to mock when Open-Meteo has no forecast
    const h = await (await home(req(`/api/trips/${TRIP_IDS.bali}/home`, { token: priya }), bali)).json();
    expect(h.phase).toBe(phase);
  });
  it('reset returns to the real clock', async () => {
    const r = await demoClock(
      req('/api/demo/clock', { token: priya, body: { tripId: TRIP_IDS.bali, reset: true } }),
      undefined,
    );
    expect((await r.json()).phase).toBe('pre_trip');
  });
});

describe('timeline', () => {
  it('groups bookings by day', async () => {
    const t = await (
      await timeline(req(`/api/trips/${TRIP_IDS.bali}/timeline`, { token: priya }), bali)
    ).json();
    expect(t.days[0].dayIndex).toBe(0); // insurance
    expect(t.days.find((d: { dayIndex: number }) => d.dayIndex === 2).items[0].title).toMatch(
      /Monkey Forest/,
    );
  });
});

describe('documents', () => {
  it('uploads a passport photo and bumps the pack version', async () => {
    const before = (
      await (await pack(req(`/api/trips/${TRIP_IDS.bali}/pack`, { token: priya }), bali)).json()
    ).version;
    const form = new FormData();
    form.set('file', new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }), 'passport.jpg');
    form.set('kind', 'passport');
    const res = await uploadDoc(
      new Request(`${BASE}/api/trips/${TRIP_IDS.bali}/documents`, {
        method: 'POST',
        body: form,
        headers: { authorization: `Bearer ${priya}` },
      }),
      bali,
    );
    expect(res.status).toBe(201);
    const docs = await (
      await listDocs(req(`/api/trips/${TRIP_IDS.bali}/documents`, { token: priya }), bali)
    ).json();
    expect(docs.documents.filter((d: { kind: string }) => d.kind === 'passport')).toHaveLength(3);
    const after = (await (await pack(req(`/api/trips/${TRIP_IDS.bali}/pack`, { token: priya }), bali)).json())
      .version;
    expect(after).toBe(before + 1);
  });
  it('rejects unsupported file types', async () => {
    const form = new FormData();
    form.set('file', new Blob(['x'], { type: 'text/html' }), 'x.html');
    form.set('kind', 'other');
    const res = await uploadDoc(
      new Request(`${BASE}/api/trips/${TRIP_IDS.bali}/documents`, {
        method: 'POST',
        body: form,
        headers: { authorization: `Bearer ${priya}` },
      }),
      bali,
    );
    expect(res.status).toBe(400);
  });
});

describe('co-traveller invites', () => {
  it('lead can invite; co-traveller cannot', async () => {
    const ok = await invite(
      req(`/api/trips/${TRIP_IDS.bali}/members`, {
        token: priya,
        body: { name: 'Neha Kapoor', phone: '+919810000099', relation: 'sister' },
      }),
      bali,
    );
    expect(ok.status).toBe(201);
    const no = await invite(
      req(`/api/trips/${TRIP_IDS.bali}/members`, {
        token: rohit,
        body: { name: 'X', phone: '+919810000098' },
      }),
      bali,
    );
    expect(no.status).toBe(403);
  });
});

describe('notifications inbox', () => {
  it('lists and marks read', async () => {
    await adapters().push.send(PERSONAS.priya.id, 'Hello', 'Test');
    const l = await (await listNotifications(req('/api/notifications', { token: priya }), undefined)).json();
    expect(l.unread).toBeGreaterThan(0);
    await markRead(req('/api/notifications', { token: priya, body: { all: true } }), undefined);
    const l2 = await (await listNotifications(req('/api/notifications', { token: priya }), undefined)).json();
    expect(l2.unread).toBe(0);
  });
});
