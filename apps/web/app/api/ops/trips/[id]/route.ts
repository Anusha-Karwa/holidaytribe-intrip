import { desc, eq } from 'drizzle-orm';
import { edits, feedback, tickets } from '@ht/db';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { env } from '@/lib/env';
import { json, route, type Params } from '@/lib/http';
import { getTripDetail, tripNow } from '@/lib/services/trips';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req, ['ops', 'admin']);
  const db = await getDb();
  const { trip } = await requireTripMember(db, claims, (await params).id);
  const [detail, ticketRows, editRows, feedbackRows] = await Promise.all([
    getTripDetail(db, trip),
    db.select().from(tickets).where(eq(tickets.tripId, trip.id)).orderBy(desc(tickets.createdAt)),
    db.select().from(edits).where(eq(edits.tripId, trip.id)).orderBy(desc(edits.createdAt)),
    db.select().from(feedback).where(eq(feedback.tripId, trip.id)).orderBy(desc(feedback.createdAt)),
  ]);
  return json({
    ...detail,
    now: await tripNow(db, trip.id),
    demoMode: env().DEMO_MODE,
    tickets: ticketRows,
    edits: editRows,
    feedback: feedbackRows,
  });
});
