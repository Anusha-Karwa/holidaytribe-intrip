import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { addonCatalog, bookings, destinationKit, documents, trips, tripMembers, type Db } from '@ht/db';
import { buildOfflineFaq } from '@ht/shared';
import { signFileUrl } from '../adapters/mock';
import { tripNow, tripTiming } from './trips';

type Trip = typeof trips.$inferSelect;
export const FILE_URL_TTL_S = 7 * 24 * 60 * 60; // 7 days (BUILD_SPEC §15)

/** Bump whenever anything in the pack changes so devices re-download. */
export async function bumpPackVersion(db: Db, tripId: string) {
  await db
    .update(trips)
    .set({ offlinePackVersion: sql`${trips.offlinePackVersion} + 1` })
    .where(eq(trips.id, tripId));
}

export async function getKit(db: Db, trip: Trip) {
  const rows = await db
    .select()
    .from(destinationKit)
    .where(
      and(
        eq(destinationKit.country, trip.destinationCountry),
        or(isNull(destinationKit.city), inArray(destinationKit.city, trip.destinationCities)),
      ),
    );
  return rows.map((k) => ({
    id: k.id,
    section: k.section,
    city: k.city,
    content: k.content,
    isSample: k.isSample,
  }));
}

export async function getDocuments(db: Db, tripId: string) {
  const rows = await db
    .select()
    .from(documents)
    .where(eq(documents.tripId, tripId))
    .orderBy(asc(documents.createdAt));
  return rows.map((d) => ({
    id: d.id,
    memberId: d.memberId,
    kind: d.kind,
    title: d.title,
    expiresOn: d.expiresOn,
    fileId: d.fileId,
    url: d.fileId ? signFileUrl(d.fileId, FILE_URL_TTL_S) : null,
  }));
}

/**
 * The offline trip pack (BUILD_SPEC §15): everything a traveller needs with zero network.
 * Members' phone numbers and document numbers are never included.
 */
export async function buildTripPack(db: Db, trip: Trip) {
  const [members, bookingRows, docs, kit] = await Promise.all([
    db.select().from(tripMembers).where(eq(tripMembers.tripId, trip.id)),
    db.select().from(bookings).where(eq(bookings.tripId, trip.id)).orderBy(asc(bookings.startAt)),
    getDocuments(db, trip.id),
    getKit(db, trip),
  ]);
  const cities = [...trip.destinationCities, 'Bali'];
  const addons = await db.select().from(addonCatalog).where(inArray(addonCatalog.destinationCity, cities));
  const now = await tripNow(db, trip.id);
  const faq = buildOfflineFaq({ trip, bookings: bookingRows, kit });
  return {
    faq,
    emergency: {
      tripCode: trip.code,
      tripExpertName: trip.tripExpertName,
      tripExpertPhone: trip.tripExpertPhone,
      hotels: bookingRows
        .filter((b) => b.type === 'hotel')
        .map((b) => ({
          id: b.id,
          title: b.title,
          phone: b.supplierPhone,
          addressEn: b.addressEn,
          addressLocal: b.addressLocal,
          startAt: b.startAt,
          endAt: b.endAt,
          lat: b.lat,
          lng: b.lng,
        })),
    },
    version: trip.offlinePackVersion,
    generatedAt: new Date().toISOString(),
    trip: { ...trip, ...tripTiming(trip, now) },
    members: members.map((m) => ({
      id: m.id,
      profileId: m.profileId,
      name: m.name,
      relation: m.relation,
      ageGroup: m.ageGroup,
      age: m.age,
      foodPref: m.foodPref,
      role: m.role,
    })),
    bookings: bookingRows.map(({ mockFail: _mf, ...b }) => ({
      ...b,
      voucherUrl: b.voucherFileId ? signFileUrl(b.voucherFileId, FILE_URL_TTL_S) : null,
    })),
    documents: docs,
    kit,
    addons: addons.map((a) => ({
      id: a.id,
      city: a.destinationCity,
      title: a.title,
      description: a.description,
      pricePaisePerPerson: a.pricePaisePerPerson,
      durationMinutes: a.durationMinutes,
      tags: a.tags,
    })),
  };
}

export type TripPack = Awaited<ReturnType<typeof buildTripPack>>;
