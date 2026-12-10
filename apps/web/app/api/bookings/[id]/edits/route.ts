import { eq } from 'drizzle-orm';
import { bookings } from '@ht/db';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, notFound, route, type Params } from '@/lib/http';
import { allowedEdits } from '@/lib/services/edits';

/** "Change this": the changes possible for a booking; disabled ones carry the reason. */
export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req);
  const db = await getDb();
  const id = (await params).id;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('Booking not found.');
  const [b] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
  if (!b) throw notFound('Booking not found.');
  const { trip, member, staff } = await requireTripMember(db, claims, b.tripId);
  const options = await allowedEdits(db, trip, { profileId: claims.sub, member, staff }, b.id);
  const { mockFail: _mf, ...booking } = b;
  return json({ booking, options, isLead: staff || member?.role === 'lead', timezone: trip.timezone });
});
