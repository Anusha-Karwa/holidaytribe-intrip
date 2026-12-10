import { and, eq } from 'drizzle-orm';
import { tripMembers, trips, type Db } from '@ht/db';
import type { AuthClaims, MemberRole } from '@ht/shared';
import { forbidden, notFound } from '../http';
import { isStaff } from './session';

type Trip = typeof trips.$inferSelect;
type Member = typeof tripMembers.$inferSelect;

export interface TripAccess {
  trip: Trip;
  /** The caller's membership; null for ops/admin. */
  member: Member | null;
  staff: boolean;
}

/**
 * Access control (BUILD_SPEC §6): travellers may only access trips where they are a trip_member;
 * `role: 'lead'` additionally requires the lead; ops/admin can access everything.
 */
export async function requireTripMember(
  db: Db,
  claims: AuthClaims,
  tripId: string,
  role?: MemberRole,
): Promise<TripAccess> {
  if (!/^[0-9a-f-]{36}$/i.test(tripId)) throw notFound('Trip not found.');
  const [trip] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
  if (!trip) throw notFound('Trip not found.');
  if (isStaff(claims)) return { trip, member: null, staff: true };

  const [member] = await db
    .select()
    .from(tripMembers)
    .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.profileId, claims.sub)))
    .limit(1);
  if (!member) throw forbidden('You are not a traveller on this trip.', 'not_trip_member');
  if (role === 'lead' && member.role !== 'lead') {
    const [lead] = await db
      .select({ name: tripMembers.name })
      .from(tripMembers)
      .where(and(eq(tripMembers.tripId, tripId), eq(tripMembers.role, 'lead')))
      .limit(1);
    const first = lead?.name.split(' ')[0] ?? 'the trip lead';
    throw forbidden(`Ask ${first} (trip lead) to make this change.`, 'lead_only');
  }
  return { trip, member, staff: false };
}
