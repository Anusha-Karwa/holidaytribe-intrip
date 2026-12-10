import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { listOpsEdits } from '@/lib/services/editFlow';

export const GET = route(async (req) => {
  await requireAuth(req, ['ops', 'admin']);
  return json({ edits: await listOpsEdits(await getDb()) });
});
