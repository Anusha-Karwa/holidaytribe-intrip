import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';
import { listSupplierReviews } from '@/lib/services/reviews';

export const GET = route(async (req) => {
  await requireAuth(req, ['ops', 'admin']);
  return json(await listSupplierReviews(await getDb()));
});
