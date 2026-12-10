import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { editAccess } from '@/lib/services/editAccess';
import { editView } from '@/lib/services/editFlow';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const db = await getDb();
  const { edit, trip, who } = await editAccess(db, await requireAuth(req), (await params).id);
  return json({
    ...(await editView(db, edit)),
    canAct: who.staff || who.member?.role === 'lead',
    timezone: trip.timezone,
    expertName: trip.tripExpertName,
  });
});
