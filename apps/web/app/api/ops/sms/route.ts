import { desc } from 'drizzle-orm';
import { smsLog } from '@ht/db';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { json, route } from '@/lib/http';

export const GET = route(async (req) => {
  await requireAuth(req, ['ops', 'admin']);
  const rows = await (await getDb()).select().from(smsLog).orderBy(desc(smsLog.createdAt)).limit(200);
  return json({ sms: rows });
});
