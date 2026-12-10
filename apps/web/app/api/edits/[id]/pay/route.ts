import { editPaySchema } from '@ht/shared';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route, type Params } from '@/lib/http';
import { editAccess } from '@/lib/services/editAccess';
import { editView, loadEdit, pay, scheduleApply } from '@/lib/services/editFlow';

/** Verify payment (mock sheet or Razorpay), then the supplier applies the change. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const db = await getDb();
  const { edit, trip } = await editAccess(db, await requireAuth(req), (await params).id, 'lead');
  const { payment } = await parseJson(req, editPaySchema);
  const e = await pay(db, trip, edit, payment);
  if (e.status === 'pending_supplier') await scheduleApply(db, e.id);
  return json(await editView(db, await loadEdit(db, e.id)));
});
