import { beforeAll, describe, expect, it } from 'vitest';
import { PERSONAS, TRIP_IDS } from '@ht/db/seed';
import { GET as getFile } from '@/app/api/files/[id]/route';
import { GET as getTrip } from '@/app/api/trips/[id]/route';
import { requireTripMember } from '@/lib/auth/access';
import { signFileUrl } from '@/lib/adapters/mock';
import { getDb, getDbHandle } from '@/lib/db';
import { ctx, loginAs, req } from './helpers';

let priya: string, rohit: string, arjun: string, ops: string;

beforeAll(async () => {
  await getDbHandle();
  [priya, rohit, arjun, ops] = await Promise.all([
    loginAs('priya'),
    loginAs('rohit'),
    loginAs('arjun'),
    loginAs('ops'),
  ]);
});

describe('access control: travellers only see their own trips', () => {
  it('Priya can read her Bali trip with 12 bookings', async () => {
    const res = await getTrip(
      req(`/api/trips/${TRIP_IDS.bali}`, { token: priya }),
      ctx({ id: TRIP_IDS.bali }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.bookings).toHaveLength(12);
    expect(body.myRole).toBe('lead');
    expect(body.bookings[0].mockFail).toBeUndefined();
    expect(body.members.every((m: Record<string, unknown>) => !('phone' in m))).toBe(true);
  });
  it('Priya CANNOT read Arjun’s Thailand trip', async () => {
    const res = await getTrip(
      req(`/api/trips/${TRIP_IDS.thai}`, { token: priya }),
      ctx({ id: TRIP_IDS.thai }),
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('not_trip_member');
  });
  it('Arjun CANNOT read Priya’s Bali trip', async () => {
    const res = await getTrip(
      req(`/api/trips/${TRIP_IDS.bali}`, { token: arjun }),
      ctx({ id: TRIP_IDS.bali }),
    );
    expect(res.status).toBe(403);
  });
  it('unauthenticated requests are rejected', async () => {
    const res = await getTrip(req(`/api/trips/${TRIP_IDS.bali}`), ctx({ id: TRIP_IDS.bali }));
    expect(res.status).toBe(401);
  });
  it('unknown or malformed trip ids are 404', async () => {
    const res = await getTrip(req('/api/trips/not-a-uuid', { token: priya }), ctx({ id: 'not-a-uuid' }));
    expect(res.status).toBe(404);
  });
  it('ops can read any trip', async () => {
    for (const id of [TRIP_IDS.bali, TRIP_IDS.thai, TRIP_IDS.dubai]) {
      const res = await getTrip(req(`/api/trips/${id}`, { token: ops }), ctx({ id }));
      expect(res.status).toBe(200);
    }
  });
});

describe('requireTripMember(role: lead)', () => {
  it('allows the lead', async () => {
    const db = await getDb();
    const a = await requireTripMember(
      db,
      { sub: PERSONAS.priya.id, role: 'traveller' },
      TRIP_IDS.bali,
      'lead',
    );
    expect(a.member?.role).toBe('lead');
  });
  it('blocks a co-traveller with “Ask Priya (trip lead)”', async () => {
    const db = await getDb();
    await expect(
      requireTripMember(db, { sub: PERSONAS.rohit.id, role: 'traveller' }, TRIP_IDS.bali, 'lead'),
    ).rejects.toMatchObject({
      status: 403,
      code: 'lead_only',
      message: 'Ask Priya (trip lead) to make this change.',
    });
    expect(rohit).toBeTruthy();
  });
});

describe('signed file URLs', () => {
  it('serves a voucher with a valid signature', async () => {
    const db = await getDb();
    const { bookings } = await import('@ht/db');
    const { eq } = await import('drizzle-orm');
    const [b] = await db.select().from(bookings).where(eq(bookings.tripId, TRIP_IDS.bali)).limit(1);
    const url = signFileUrl(b!.voucherFileId!, 60);
    const res = await getFile(req(url), ctx({ id: b!.voucherFileId! }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(new TextDecoder().decode((await res.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
  });
  it('rejects expired or forged signatures', async () => {
    const id = '00000000-0000-5000-8000-000000000000';
    const expired = signFileUrl(id, -10);
    expect((await getFile(req(expired), ctx({ id }))).status).toBe(403);
    expect((await getFile(req(`/api/files/${id}?exp=9999999999&sig=forged`), ctx({ id }))).status).toBe(403);
  });
});
