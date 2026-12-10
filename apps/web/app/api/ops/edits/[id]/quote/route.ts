import { opsEditQuoteSchema } from '@ht/shared';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, parseJson, route, type Params } from '@/lib/http';
import { editView, opsQuote } from '@/lib/services/editFlow';

/** Trip expert's quote for an agent-led request → Price Card in the traveller's app. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const staff = await requireAuth(req, ['ops', 'admin']);
  const input = await parseJson(req, opsEditQuoteSchema);
  const db = await getDb();
  return json(await editView(db, await opsQuote(db, (await params).id, staff.sub, input)));
});
