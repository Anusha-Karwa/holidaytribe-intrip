import { z } from 'zod';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route, type Params } from '@/lib/http';
import { SIM_ACTIONS, simulate } from '@/lib/services/guardian';

const schema = z.object({
  action: z.enum(SIM_ACTIONS),
  minutes: z.number().int().min(1).max(1440).optional(),
});

/** Ops Guardian simulator: delay arrival, cancel return, driver not checked in, rain tomorrow, run, reset. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const claims = await requireAuth(req, ['ops', 'admin']);
  const db = await getDb();
  const { trip } = await requireTripMember(db, claims, (await params).id);
  const { action, minutes } = await parseJson(req, schema);
  const r = await simulate(db, trip, action, minutes);
  return json({
    events: r.events.map((e) => ({
      id: e.id,
      kind: e.kind,
      actionStatus: e.actionStatus,
      actionTaken: e.actionTaken,
      travellerMessage: e.travellerMessage,
      ticketId: e.ticketId,
    })),
  });
});
