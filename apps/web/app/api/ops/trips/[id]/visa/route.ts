import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { tripMembers, trips } from '@ht/db';
import { VISA_STATUSES } from '@ht/shared';
import { adapters } from '@/lib/adapters';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route, type Params } from '@/lib/http';
import { track } from '@/lib/services/analytics';

const schema = z.object({ status: z.enum(VISA_STATUSES), visaType: z.string().trim().max(80).optional() });

const LABEL: Record<(typeof VISA_STATUSES)[number], string> = Object.fromEntries(
  VISA_STATUSES.map((s) => [s, s.replace(/_/g, ' ')]),
) as never;

/** Ops: set the trip's visa status; travellers get a push and the offline pack refreshes. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req, ['ops', 'admin']);
  const db = await getDb();
  const { trip } = await requireTripMember(db, claims, (await params).id);
  const { status, visaType } = await parseJson(req, schema);
  const [updated] = await db
    .update(trips)
    .set({
      visaStatus: status,
      visaType: visaType ?? trip.visaType,
      visaUpdatedAt: new Date(),
      offlinePackVersion: sql`${trips.offlinePackVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(trips.id, trip.id))
    .returning();
  const members = await db
    .select({ profileId: tripMembers.profileId })
    .from(tripMembers)
    .where(eq(tripMembers.tripId, trip.id));
  await Promise.all(
    members
      .filter((m) => m.profileId)
      .map((m) =>
        adapters().push.send(
          m.profileId!,
          'Visa update',
          `Your ${trip.destinationCountry} visa: ${LABEL[status]}.`,
          {
            tripId: trip.id,
            kind: 'visa',
            route: '/(tabs)/plan',
          },
        ),
      ),
  );
  await track(db, 'visa_status_changed', { status }, { profileId: claims.sub, tripId: trip.id });
  return json({ trip: updated });
});
