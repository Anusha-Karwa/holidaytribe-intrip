import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route, type Params } from '@/lib/http';
import { editAccess } from '@/lib/services/editAccess';
import { editView, requote } from '@/lib/services/editFlow';

/** Fresh price right before payment. `changed: true` → show "The price changed from X to Y" and stop. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const db = await getDb();
  const { edit, trip } = await editAccess(db, await requireAuth(req), (await params).id, 'lead');
  const r = await requote(db, trip, edit);
  return json({
    changed: r.changed,
    previousNewPricePaise: r.previousNewPricePaise,
    order: r.order,
    ...(await editView(db, r.edit)),
  });
});
