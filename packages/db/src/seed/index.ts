/**
 * Idempotent demo seed (BUILD_SPEC §5). Wipes app tables and re-inserts with deterministic ids.
 * All trip dates are computed relative to `now` so the demo always works.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';
import { sql } from 'drizzle-orm';
import {
  addDaysToDateString,
  bayesianScore,
  chunkText,
  formatINR,
  hashEmbed,
  localDateString,
  NEW_ITEM_THRESHOLD,
  priorFor,
  round2,
} from '@ht/shared';
import type { DbHandle } from '../client';
import * as s from '../schema';
import { BALI_TZ, baliAddons, baliBookings, baliKit, baliSupplierItems } from './bali';
import { SAMPLE_FAQS, SAMPLE_POLICIES } from './knowledge';
import { DUBAI_TZ, THAI_TZ, dubaiBookings, dubaiKit, thaiBookings, thaiKit } from './others';
import { makeVoucherPdf } from './pdf';
import type { BookingSeed, KitSeed, SupplierItemSeed } from './types';
import { rupees, sid } from './util';

export { dayAt, sid } from './util';
export { clearAnalyticsSeed, DEMO_PHONE_PREFIX, DEMO_TRIP_PREFIX, seedAnalytics } from './analytics';

export const DEMO_PASSWORD = 'demo1234';
export const DEMO_OTP = '123456';
export const MOCK_EMBED_MODEL = 'mock-hash-v1';

export const PERSONAS = {
  priya: { id: sid('profile:priya'), phone: '+919810000001', name: 'Priya Sharma' },
  rohit: { id: sid('profile:rohit'), phone: '+919810000002', name: 'Rohit Sharma' },
  arjun: { id: sid('profile:arjun'), phone: '+919810000003', name: 'Arjun Nair' },
  meera: { id: sid('profile:meera'), phone: '+919810000004', name: 'Meera Nair' },
  kavita: { id: sid('profile:kavita'), phone: '+919810000005', name: 'Kavita Iyer' },
  ops: { id: sid('profile:ops1'), email: 'ops1@demo.holidaytribe', name: 'Rahul Verma' },
  admin: { id: sid('profile:admin'), email: 'admin@demo.holidaytribe', name: 'Asha Menon' },
} as const;

export const TRIP_IDS = {
  bali: sid('trip:HT-BALI-2412'),
  thai: sid('trip:HT-THAI-2501'),
  dubai: sid('trip:HT-DXB-2411'),
} as const;

const extraSupplierItems: SupplierItemSeed[] = [
  {
    key: 'si-dxb-suites',
    name: 'Marina Family Suites, Dubai',
    type: 'hotel',
    destinationCity: 'Dubai',
    priceBand: 'mid',
    reviewCount: 52,
    ratingSum: 218,
    topTags: [
      { tag: 'Great for kids', count: 30, positive: true },
      { tag: 'Noisy', count: 8, positive: false },
    ],
  },
  {
    key: 'si-dxb-safari',
    name: 'Desert safari (Dune Days)',
    type: 'activity',
    destinationCity: 'Dubai',
    priceBand: 'mid',
    reviewCount: 70,
    ratingSum: 301,
    topTags: [
      { tag: 'Worth the money', count: 33, positive: true },
      { tag: 'Hidden costs', count: 9, positive: false },
    ],
  },
];

export interface SeedOptions {
  now?: Date;
  /** When set, voucher PDFs are also written here (apps/web/public/seed-vouchers). */
  voucherDir?: string;
}

export interface SeedResult {
  trips: number;
  bookings: number;
  kbChunks: number;
  baliStart: string;
  thaiStart: string;
}

export async function seedDemo(handle: DbHandle, opts: SeedOptions = {}): Promise<SeedResult> {
  const now = opts.now ?? new Date();
  const { db } = handle;
  await handle.exec(`TRUNCATE ${s.ALL_TABLE_NAMES.map((t) => `"${t}"`).join(', ')} CASCADE;`);
  if (opts.voucherDir) mkdirSync(opts.voucherDir, { recursive: true });

  // ── profiles
  const opsHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const P = PERSONAS;
  await db.insert(s.profiles).values([
    {
      id: P.priya.id,
      fullName: P.priya.name,
      phone: P.priya.phone,
      role: 'traveller',
      preferredLanguage: 'en',
      referralCode: 'PRIYA1500',
      emergencyContactName: 'Neha Kapoor (sister)',
      emergencyContactPhone: '+919810000099',
    },
    {
      id: P.rohit.id,
      fullName: P.rohit.name,
      phone: P.rohit.phone,
      role: 'traveller',
      referralCode: 'ROHIT1500',
    },
    {
      id: P.arjun.id,
      fullName: P.arjun.name,
      phone: P.arjun.phone,
      role: 'traveller',
      foodPref: 'non_veg',
      pace: 'balanced',
      referralCode: 'ARJUN1500',
      onboardedAt: now,
    },
    {
      id: P.meera.id,
      fullName: P.meera.name,
      phone: P.meera.phone,
      role: 'traveller',
      foodPref: 'eggetarian',
      referralCode: 'MEERA1500',
      onboardedAt: now,
    },
    {
      id: P.kavita.id,
      fullName: P.kavita.name,
      phone: P.kavita.phone,
      role: 'traveller',
      foodPref: 'veg',
      referralCode: 'KAVITA1500',
      onboardedAt: now,
    },
    { id: P.ops.id, fullName: P.ops.name, email: P.ops.email, passwordHash: opsHash, role: 'ops' },
    { id: P.admin.id, fullName: P.admin.name, email: P.admin.email, passwordHash: opsHash, role: 'admin' },
  ]);

  // ── supplier items
  const supplierSeeds = [...baliSupplierItems, ...extraSupplierItems];
  // Bayesian score per §12: prior = peer average (same type + city + band), blended with the expert score.
  const seedScore = (it: (typeof supplierSeeds)[number]) => {
    const peers = supplierSeeds
      .filter(
        (p) =>
          p.key !== it.key &&
          p.type === it.type &&
          p.destinationCity === it.destinationCity &&
          p.priceBand === it.priceBand &&
          p.reviewCount >= NEW_ITEM_THRESHOLD,
      )
      .map((p) => p.ratingSum / p.reviewCount);
    return round2(bayesianScore(priorFor(peers, it.expertInspectionScore), it.ratingSum, it.reviewCount));
  };
  await db.insert(s.supplierItems).values(
    supplierSeeds.map((it) => ({
      bayesScore: seedScore(it),
      id: sid(it.key),
      name: it.name,
      type: it.type,
      destinationCity: it.destinationCity,
      priceBand: it.priceBand,
      expertInspectionScore: it.expertInspectionScore ?? null,
      expertNote: it.expertNote ?? null,
      reviewCount: it.reviewCount,
      ratingSum: it.ratingSum,
      weightedN: it.reviewCount,
      weightedSum: it.ratingSum,
      importedReviewCount: it.reviewCount,
      importedRatingSum: it.ratingSum,
      importedTags: it.topTags,
      topTags: it.topTags,
      isNew: it.reviewCount < 5,
    })),
  );

  // ── trips
  const baliStart = addDaysToDateString(localDateString(now, BALI_TZ), 14);
  const thaiStart = localDateString(now, THAI_TZ);
  const dubaiStart = addDaysToDateString(localDateString(now, DUBAI_TZ), -40);
  const baliB = baliBookings(baliStart);
  const thaiB = thaiBookings(thaiStart);
  const dubaiB = dubaiBookings(dubaiStart);
  const total = (b: BookingSeed[]) => b.reduce((a, x) => a + x.pricePaise, 0);

  await db.insert(s.trips).values([
    {
      id: TRIP_IDS.bali,
      code: 'HT-BALI-2412',
      title: 'Bali Family Holiday',
      destinationCountry: 'Indonesia',
      destinationCities: ['Ubud', 'Seminyak'],
      startDate: baliStart,
      endDate: addDaysToDateString(baliStart, 7),
      leadTravellerId: P.priya.id,
      tripExpertName: 'Nikita Rao',
      tripExpertPhone: '+919800000111',
      tripExpertPhotoUrl: '/seed-images/expert-nikita.png',
      totalPricePaise: total(baliB),
      timezone: BALI_TZ,
      status: 'booked',
      visaStatus: 'submitted',
      visaType: 'Indonesia e-VOA',
      visaUpdatedAt: now,
      hasKids: true,
      hasElders: true,
      budgetBand: 'premium',
    },
    {
      id: TRIP_IDS.thai,
      code: 'HT-THAI-2501',
      title: 'Thailand Anniversary Escape',
      destinationCountry: 'Thailand',
      destinationCities: ['Bangkok', 'Phuket'],
      startDate: thaiStart,
      endDate: addDaysToDateString(thaiStart, 6),
      leadTravellerId: P.arjun.id,
      tripExpertName: 'Kabir Malhotra',
      tripExpertPhone: '+919800000222',
      totalPricePaise: total(thaiB),
      timezone: THAI_TZ,
      status: 'in_progress',
      visaStatus: 'not_required',
      visaType: 'Visa exempt for Indian passports (verify before travel)',
      occasion: 'anniversary',
      budgetBand: 'mid',
    },
    {
      id: TRIP_IDS.dubai,
      code: 'HT-DXB-2411',
      title: 'Dubai Family Break',
      destinationCountry: 'United Arab Emirates',
      destinationCities: ['Dubai'],
      startDate: dubaiStart,
      endDate: addDaysToDateString(dubaiStart, 5),
      leadTravellerId: P.kavita.id,
      tripExpertName: 'Nikita Rao',
      tripExpertPhone: '+919800000111',
      totalPricePaise: total(dubaiB),
      timezone: DUBAI_TZ,
      status: 'completed',
      visaStatus: 'approved',
      visaType: 'UAE tourist e-visa',
      hasKids: true,
      budgetBand: 'mid',
    },
  ]);

  // ── members
  const m = (trip: string, key: string) => sid(`member:${trip}:${key}`);
  await db.insert(s.tripMembers).values([
    {
      id: m('bali', 'priya'),
      tripId: TRIP_IDS.bali,
      profileId: P.priya.id,
      name: 'Priya Sharma',
      phone: P.priya.phone,
      relation: 'self',
      ageGroup: 'adult',
      age: 38,
      role: 'lead',
      joinedAt: now,
    },
    {
      id: m('bali', 'rohit'),
      tripId: TRIP_IDS.bali,
      profileId: P.rohit.id,
      name: 'Rohit Sharma',
      phone: P.rohit.phone,
      relation: 'husband',
      ageGroup: 'adult',
      age: 41,
      role: 'co_traveller',
      joinedAt: now,
    },
    {
      id: m('bali', 'aarav'),
      tripId: TRIP_IDS.bali,
      name: 'Aarav Sharma',
      relation: 'son',
      ageGroup: 'child',
      age: 9,
    },
    {
      id: m('bali', 'anaya'),
      tripId: TRIP_IDS.bali,
      name: 'Anaya Sharma',
      relation: 'daughter',
      ageGroup: 'child',
      age: 6,
    },
    {
      id: m('bali', 'ramesh'),
      tripId: TRIP_IDS.bali,
      name: 'Ramesh Sharma',
      relation: 'father',
      ageGroup: 'senior',
      age: 68,
      foodPref: 'veg',
    },
    {
      id: m('bali', 'sunita'),
      tripId: TRIP_IDS.bali,
      name: 'Sunita Sharma',
      relation: 'mother',
      ageGroup: 'senior',
      age: 64,
    },
    {
      id: m('thai', 'arjun'),
      tripId: TRIP_IDS.thai,
      profileId: P.arjun.id,
      name: 'Arjun Nair',
      phone: P.arjun.phone,
      relation: 'self',
      ageGroup: 'adult',
      age: 29,
      role: 'lead',
      joinedAt: now,
    },
    {
      id: m('thai', 'meera'),
      tripId: TRIP_IDS.thai,
      profileId: P.meera.id,
      name: 'Meera Nair',
      phone: P.meera.phone,
      relation: 'wife',
      ageGroup: 'adult',
      age: 27,
      role: 'co_traveller',
      joinedAt: now,
    },
    {
      id: m('dubai', 'kavita'),
      tripId: TRIP_IDS.dubai,
      profileId: P.kavita.id,
      name: 'Kavita Iyer',
      phone: P.kavita.phone,
      relation: 'self',
      ageGroup: 'adult',
      age: 40,
      role: 'lead',
      joinedAt: now,
    },
    {
      id: m('dubai', 'vikram'),
      tripId: TRIP_IDS.dubai,
      name: 'Vikram Iyer',
      relation: 'husband',
      ageGroup: 'adult',
      age: 42,
    },
    {
      id: m('dubai', 'diya'),
      tripId: TRIP_IDS.dubai,
      name: 'Diya Iyer',
      relation: 'daughter',
      ageGroup: 'child',
      age: 10,
    },
  ]);

  // ── bookings (+ voucher PDFs in file_blobs)
  const allBookings: { tripId: string; b: BookingSeed }[] = [
    ...baliB.map((b) => ({ tripId: TRIP_IDS.bali, b })),
    ...thaiB.map((b) => ({ tripId: TRIP_IDS.thai, b })),
    ...dubaiB.map((b) => ({ tripId: TRIP_IDS.dubai, b })),
  ];
  for (const { tripId, b } of allBookings) {
    let voucherFileId: string | null = null;
    if (b.voucherLines) {
      const pdf = makeVoucherPdf(b.title, [
        ...b.voucherLines,
        `Price paid: ${formatINR(b.pricePaise)} (incl. taxes)`,
      ]);
      voucherFileId = sid(`file:voucher:${b.key}`);
      await db.insert(s.fileBlobs).values({
        id: voucherFileId,
        contentType: 'application/pdf',
        filename: `${b.key}.pdf`,
        bytes: pdf,
        size: pdf.length,
      });
      if (opts.voucherDir) writeFileSync(join(opts.voucherDir, `${b.key}.pdf`), pdf);
    }
    const details = { ...b.details };
    if (typeof details.linkedFlightKey === 'string') {
      details.linkedFlightBookingId = sid(`booking:${details.linkedFlightKey}`);
      delete details.linkedFlightKey;
    }
    await db.insert(s.bookings).values({
      id: sid(`booking:${b.key}`),
      tripId,
      type: b.type,
      title: b.title,
      supplierName: b.supplierName ?? null,
      supplierPhone: b.supplierPhone ?? null,
      status: b.status ?? 'confirmed',
      startAt: b.startAt,
      endAt: b.endAt ?? null,
      dayIndex: b.dayIndex,
      locationName: b.locationName ?? null,
      addressEn: b.addressEn ?? null,
      addressLocal: b.addressLocal ?? null,
      lat: b.lat ?? null,
      lng: b.lng ?? null,
      details: { ...details, seedKey: b.key },
      voucherFileId,
      pricePaise: b.pricePaise,
      inclusions: b.inclusions ?? [],
      cancellationTerms: b.cancellationTerms ?? null,
      freeCancelUntil: b.freeCancelUntil ?? null,
      supplierItemId: b.supplierItemKey ? sid(b.supplierItemKey) : null,
    });
    if (voucherFileId) {
      await db.insert(s.documents).values({
        id: sid(`doc:voucher:${b.key}`),
        tripId,
        kind: b.type === 'insurance' ? 'insurance' : 'voucher',
        title: b.title,
        fileId: voucherFileId,
      });
    }
  }

  // ── passports: 2 of 6 uploaded on the Bali trip (readiness starts incomplete); placeholders only, no real numbers
  for (const who of ['priya', 'rohit'] as const) {
    const pdf = makeVoucherPdf(
      `Passport (demo placeholder) - ${who === 'priya' ? 'Priya' : 'Rohit'} Sharma`,
      ['Demo placeholder. No real passport data is stored in seed data.'],
    );
    const fileId = sid(`file:passport:${who}`);
    await db.insert(s.fileBlobs).values({
      id: fileId,
      contentType: 'application/pdf',
      filename: `passport-${who}.pdf`,
      bytes: pdf,
      size: pdf.length,
    });
    await db.insert(s.documents).values({
      id: sid(`doc:passport:${who}`),
      tripId: TRIP_IDS.bali,
      memberId: m('bali', who),
      kind: 'passport',
      title: 'Passport',
      fileId,
      expiresOn: addDaysToDateString(baliStart, 900),
    });
  }

  // ── destination kit, add-ons
  const kits: KitSeed[] = [...baliKit, ...thaiKit, ...dubaiKit];
  await db.insert(s.destinationKit).values(
    kits.map((k, i) => ({
      id: sid(`kit:${k.country}:${k.city ?? ''}:${k.section}:${i}`),
      country: k.country,
      city: k.city ?? null,
      section: k.section,
      content: k.content,
      isSample: k.isSample,
    })),
  );
  await db.insert(s.addonCatalog).values(
    baliAddons.map((a) => ({
      id: sid(a.key),
      destinationCity: a.destinationCity,
      title: a.title,
      description: a.description,
      pricePaisePerPerson: a.pricePaisePerPerson,
      durationMinutes: a.durationMinutes,
      category: a.category,
      tags: a.tags,
      pickupIncluded: a.pickupIncluded,
      availableSlots: a.availableSlots,
    })),
  );

  // ── supplier price rules (mock supplier quotes, Phase 6)
  const bk = (key: string) => sid(`booking:${key}`);
  await db.insert(s.supplierPriceRules).values([
    {
      id: sid('rule:bali-pickup'),
      bookingId: bk('bali-transfer-arrival'),
      kind: 'pickup_time',
      label: 'Re-time pickup',
      pricePaise: 0,
      available: true,
    },
    {
      id: sid('rule:bali-meal'),
      bookingId: bk('bali-hotel-ubud'),
      kind: 'meal_preference',
      label: 'Meal preference',
      pricePaise: 0,
      available: true,
    },
    {
      id: sid('rule:bali-ubud-upgrade'),
      bookingId: bk('bali-hotel-ubud'),
      kind: 'room_upgrade',
      label: 'Three-bedroom pool villa',
      pricePaise: rupees(9000),
      available: false,
    },
    {
      id: sid('rule:bali-sem-upgrade'),
      bookingId: bk('bali-hotel-seminyak'),
      kind: 'room_upgrade',
      label: 'Ocean-view family suite (per night)',
      pricePaise: rupees(6500),
      available: true,
    },
    {
      id: sid('rule:bali-sem-night'),
      bookingId: bk('bali-hotel-seminyak'),
      kind: 'extra_night',
      label: 'Extra night, breakfast included',
      pricePaise: rupees(14000),
      available: true,
    },
    {
      id: sid('rule:bali-ubud-night'),
      bookingId: bk('bali-hotel-ubud'),
      kind: 'extra_night',
      label: 'Extra night',
      pricePaise: rupees(32000),
      available: true,
    },
    {
      id: sid('rule:thai-phuket-night'),
      bookingId: bk('thai-hotel-phuket'),
      kind: 'extra_night',
      label: 'Extra night',
      pricePaise: rupees(11000),
      available: true,
    },
    {
      id: sid('rule:thai-phuket-upgrade'),
      bookingId: bk('thai-hotel-phuket'),
      kind: 'room_upgrade',
      label: 'Pool villa with sea view (per night)',
      pricePaise: rupees(5200),
      available: true,
    },
  ]);

  // ── mock flight status (date = departure date, trip-local)
  const flights = allBookings.filter(({ b }) => b.type === 'flight');
  await db.insert(s.mockFlightStatus).values(
    flights.map(({ tripId, b }) => {
      const tz = tripId === TRIP_IDS.bali ? BALI_TZ : tripId === TRIP_IDS.thai ? THAI_TZ : DUBAI_TZ;
      const past = b.endAt && b.endAt < now;
      return {
        id: sid(`flight:${b.key}`),
        flightNo: String(b.details.flightNo),
        date: localDateString(b.startAt, tz),
        status: past ? ('landed' as const) : ('scheduled' as const),
        delayMinutes: 0,
        gate: b.key === 'bali-flight-out' ? 'Arrival Gate 2' : null,
        terminal: b.key === 'bali-flight-out' ? 'T3 (DEL)' : null,
      };
    }),
  );

  // ── knowledge base (mock embeddings until a Gemini key exists; `pnpm kb:reembed` later)
  const kbRows: {
    source: 'policy' | 'destination' | 'trip' | 'faq';
    tripId: string | null;
    title: string;
    content: string;
    isSample: boolean;
  }[] = [];
  for (const p of SAMPLE_POLICIES)
    for (const c of chunkText(p.body))
      kbRows.push({
        source: 'policy',
        tripId: null,
        title: p.title,
        content: `${p.title}: ${c}`,
        isSample: true,
      });
  for (const f of SAMPLE_FAQS)
    kbRows.push({ source: 'faq', tripId: null, title: f.q, content: `Q: ${f.q} A: ${f.a}`, isSample: false });
  for (const k of kits) {
    const text = kitToText(k);
    for (const c of chunkText(text))
      kbRows.push({
        source: 'destination',
        tripId: null,
        title: `${k.country}${k.city ? ` · ${k.city}` : ''} · ${k.section}`,
        content: c,
        isSample: k.isSample,
      });
  }
  for (const [tripId, list] of [
    [TRIP_IDS.bali, baliB],
    [TRIP_IDS.thai, thaiB],
    [TRIP_IDS.dubai, dubaiB],
  ] as const) {
    for (const b of list) {
      const text = `${b.title} (day ${b.dayIndex}). ${b.locationName ?? ''}. ${b.addressEn ?? ''}. Inclusions: ${(b.inclusions ?? []).join(', ')}. Cancellation: ${b.cancellationTerms ?? 'n/a'}.`;
      kbRows.push({ source: 'trip', tripId, title: b.title, content: text, isSample: false });
    }
  }
  await db.insert(s.kbChunks).values(
    kbRows.map((r, i) => ({
      id: sid(`kb:${i}:${r.title}`),
      ...r,
      embedding: hashEmbed(r.content),
      embeddingModel: MOCK_EMBED_MODEL,
    })),
  );

  await db.execute(sql`SELECT 1`);
  return { trips: 3, bookings: allBookings.length, kbChunks: kbRows.length, baliStart, thaiStart };
}

function kitToText(k: KitSeed): string {
  const c = k.content as Record<string, unknown>;
  const parts: string[] = [`${k.country}${k.city ? ` ${k.city}` : ''} ${k.section}.`];
  if (k.isSample) parts.push('(sample listing)');
  for (const [key, v] of Object.entries(c)) {
    if (Array.isArray(v)) {
      parts.push(
        v
          .map((x) =>
            typeof x === 'string'
              ? x
              : Object.values(x as Record<string, unknown>)
                  .filter((y) => typeof y === 'string' || typeof y === 'number')
                  .join(' – '),
          )
          .join('. '),
      );
    } else if (typeof v === 'string') parts.push(`${key}: ${v}.`);
  }
  return parts.join(' ');
}
