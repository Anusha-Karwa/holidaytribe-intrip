import { z } from 'zod';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { badRequest, json, route } from '@/lib/http';
import { kpiDashboard } from '@/lib/services/kpis';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const schema = z.object({
  from: date.optional(),
  to: date.optional(),
  destination: z.string().trim().min(1).max(60).optional(),
});

/** North Star + KPIs (BUILD_SPEC §17), filtered by trip end date and destination. */
export const GET = route(async (req) => {
  await requireAuth(req, ['ops', 'admin']);
  const q = Object.fromEntries([...new URL(req.url).searchParams.entries()].filter(([, v]) => v !== ''));
  const f = schema.safeParse(q);
  if (!f.success) throw badRequest('Use from/to as YYYY-MM-DD.');
  return json(await kpiDashboard(await getDb(), f.data));
});
