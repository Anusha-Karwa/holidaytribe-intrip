import { sql } from 'drizzle-orm';
import { adapterModes } from '@/lib/adapters';
import { getDbHandle } from '@/lib/db';
import { env } from '@/lib/env';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET() {
  const started = Date.now();
  try {
    const h = await getDbHandle();
    await h.db.execute(sql`SELECT 1`);
    return json({
      ok: true,
      db: { ok: true, driver: h.driver, ms: Date.now() - started },
      adapters: adapterModes(),
      demoMode: env().DEMO_MODE,
    });
  } catch (err) {
    console.error('[health] db error', err);
    return json({ ok: false, db: { ok: false } }, { status: 503 });
  }
}
