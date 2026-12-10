import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { editAccess } from '@/lib/services/editAccess';
import { confirmFree, editView, loadEdit, scheduleApply } from '@/lib/services/editFlow';

/** Free changes and refunds: confirm (call /requote first), then the supplier applies it. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const db = await getDb();
  const { edit, trip } = await editAccess(db, await requireAuth(req), (await params).id, 'lead');
  const e = await confirmFree(db, trip, edit);
  if (e.status === 'pending_supplier') await scheduleApply(db, e.id);
  return json(await editView(db, await loadEdit(db, e.id)));
});
