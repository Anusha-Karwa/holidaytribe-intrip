import { asc, eq, sql } from 'drizzle-orm';
import { profiles, tickets, trips } from '@ht/db';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { DEMO_TRIP_PREFIX } from '@/lib/services/kpis';
import { tripNow, tripTiming } from '@/lib/services/trips';

export const GET = route(async (req) => {
  await requireAuth(req, ['ops', 'admin']);
  const db = await getDb();
  const rows = await db
    .select({
      trip: trips,
      leadName: profiles.fullName,
      openTickets: sql<number>`(select count(*)::int from ${tickets} where ${tickets.tripId} = ${trips.id} and ${tickets.status} <> 'resolved')`,
    })
    .from(trips)
    .leftJoin(profiles, eq(profiles.id, trips.leadTravellerId))
    // KPI demo data (`pnpm db:seed:analytics`) stays out of the working list.
    .where(sql`${trips.code} not like ${`${DEMO_TRIP_PREFIX}%`}`)
    .orderBy(asc(trips.startDate));
  return json({
    trips: await Promise.all(
      rows.map(async (r) => {
        const now = await tripNow(db, r.trip.id);
        return {
          ...r.trip,
          ...tripTiming(r.trip, now),
          leadName: r.leadName,
          openTickets: r.openTickets,
          now,
        };
      }),
    ),
  });
});
