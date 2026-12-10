import { requireAuth } from '@/lib/auth/session';
import { reembedKb } from '@/lib/ai/kb';
import { getDb } from '@/lib/db';
import { badRequest, json, route } from '@/lib/http';

export const maxDuration = 60;

/** Admin: re-embed the knowledge base with the Gemini embedding model (run once after adding GEMINI_API_KEY). */
export const POST = route(async (req) => {
  await requireAuth(req, ['admin']);
  try {
    return json({ updated: await reembedKb(await getDb()) });
  } catch (err) {
    throw badRequest((err as Error).message, 'llm_not_configured');
  }
});
