import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashEmbed } from '@ht/shared';
import { createDb, type DbHandle } from '../src/client';
import { matchKb } from '../src/kb';
import { extractRows, runMigrations } from '../src/migrate';
import { bookings, kbChunks, profiles, supplierItems, trips } from '../src/schema';
import { PERSONAS, TRIP_IDS, seedDemo, sid } from '../src/seed';

let h: DbHandle;
const NOW = new Date('2026-12-10T05:00:00Z');

beforeAll(async () => {
  h = await createDb({ pgliteDir: 'memory://' });
  await runMigrations(h);
  await seedDemo(h, { now: NOW });
});
afterAll(async () => h.close());

describe('migrations', () => {
  it('enables pgvector and creates the HNSW index', async () => {
    const ext = extractRows<{ extname: string }>(
      await h.db.execute(sql`SELECT extname FROM pg_extension WHERE extname = 'vector'`),
    );
    expect(ext).toHaveLength(1);
    const idx = extractRows<{ indexdef: string }>(
      await h.db.execute(sql`SELECT indexdef FROM pg_indexes WHERE indexname = 'kb_chunks_embedding_hnsw'`),
    );
    expect(idx[0]?.indexdef).toMatch(/hnsw/i);
  });
  it('is a no-op when re-run', async () => {
    expect(await runMigrations(h)).toEqual([]);
  });
});

describe('seed', () => {
  it('creates the three demo trips with dates relative to now', async () => {
    const rows = await h.db.select().from(trips);
    expect(rows.map((t) => t.code).sort()).toEqual(['HT-BALI-2412', 'HT-DXB-2411', 'HT-THAI-2501']);
    const bali = rows.find((t) => t.code === 'HT-BALI-2412')!;
    expect(bali.startDate).toBe('2026-12-24');
    expect(bali.endDate).toBe('2026-12-31');
    expect(bali.timezone).toBe('Asia/Makassar');
    expect(bali.visaStatus).toBe('submitted');
  });
  it('seeds 12 Bali bookings with the arrival transfer linked to the flight', async () => {
    const rows = await h.db.select().from(bookings).where(eq(bookings.tripId, TRIP_IDS.bali));
    expect(rows).toHaveLength(12);
    const transfer = rows.find((b) => b.details.seedKey === 'bali-transfer-arrival')!;
    expect(transfer.details.linkedFlightBookingId).toBe(sid('booking:bali-flight-out'));
    const flight = rows.find((b) => b.details.seedKey === 'bali-flight-out')!;
    // lands 01:40 Bali time (UTC+8) on day 1
    expect(flight.endAt?.toISOString()).toBe('2026-12-23T17:40:00.000Z');
  });
  it('seeds the new villa (2×5★) and the established villa (150 reviews ≈ 4.6)', async () => {
    const items = await h.db.select().from(supplierItems);
    const fresh = items.find((i) => i.name.includes('Kayu Manis'))!;
    const est = items.find((i) => i.name.startsWith('Sawah Indah'))!;
    expect([fresh.reviewCount, fresh.ratingSum, fresh.isNew]).toEqual([2, 10, true]);
    expect(est.reviewCount).toBe(150);
    expect(est.ratingSum / est.reviewCount).toBeCloseTo(4.6, 2);
  });
  it('hashes ops passwords and never stores them in plain text', async () => {
    const [ops] = await h.db.select().from(profiles).where(eq(profiles.id, PERSONAS.ops.id));
    expect(ops?.passwordHash).toMatch(/^\$2[aby]\$/);
  });
  it('is idempotent (re-seeding keeps ids stable and counts equal)', async () => {
    const before = (await h.db.select().from(bookings)).length;
    await seedDemo(h, { now: NOW });
    const after = await h.db.select().from(bookings);
    expect(after).toHaveLength(before);
    expect(after.some((b) => b.id === sid('booking:bali-flight-out'))).toBe(true);
  });
});

describe('knowledge base search (pgvector)', () => {
  it('returns the Ubud veg food listing for a veg food query', async () => {
    const hits = await matchKb(h.db, hashEmbed('vegetarian Jain food restaurants Ubud'), TRIP_IDS.bali, 6);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((x) => /Ubud · food/.test(x.title ?? ''))).toBe(true);
  });
  it('never returns another trip’s chunks', async () => {
    const hits = await matchKb(
      h.db,
      hashEmbed('Phuket Kata Cliffside resort pool access'),
      TRIP_IDS.bali,
      20,
    );
    const tripIds = new Set(hits.map((x) => x.tripId).filter(Boolean));
    expect([...tripIds].every((t) => t === TRIP_IDS.bali)).toBe(true);
  });
  it('stores 768-dim embeddings', async () => {
    const [row] = await h.db.select().from(kbChunks).limit(1);
    expect(row?.embedding).toHaveLength(768);
  });
});

describe('embedded migrations', () => {
  it('match drizzle/*.sql on disk (run `pnpm db:generate` if this fails)', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { resolve, join } = await import('node:path');
    const { MIGRATIONS } = await import('../src/migrations.generated');
    const dir = resolve(import.meta.dirname, '../drizzle');
    const onDisk = readdirSync(dir)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    expect(MIGRATIONS.map((m) => m.name)).toEqual(onDisk);
    for (const m of MIGRATIONS) expect(m.sql).toBe(readFileSync(join(dir, m.name), 'utf8'));
  });
});

describe('analytics seed', () => {
  it('creates ~120 labelled demo trips, is idempotent and leaves the demo trips alone', async () => {
    const { seedAnalytics, clearAnalyticsSeed } = await import('../src/seed');
    const a = await seedAnalytics(h, { now: NOW });
    expect(a.trips).toBe(120);
    expect(a.tickets).toBeGreaterThan(50);
    const b = await seedAnalytics(h, { now: NOW });
    expect(b).toEqual(a);
    const all = await h.db.select({ code: trips.code }).from(trips);
    expect(all.filter((t) => t.code.startsWith('HT-DEMO-'))).toHaveLength(120);
    expect(all.map((t) => t.code)).toEqual(
      expect.arrayContaining(['HT-BALI-2412', 'HT-THAI-2501', 'HT-DXB-2411']),
    );
    await clearAnalyticsSeed(h);
    expect(await h.db.select({ code: trips.code }).from(trips)).toHaveLength(3);
  });
});
