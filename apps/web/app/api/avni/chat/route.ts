import { chatRequestSchema, type ChatEvent } from '@ht/shared';
import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { runAvniTurn } from '@/lib/ai/agent';
import { getDb } from '@/lib/db';
import { parseJson, route } from '@/lib/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** POST /api/avni/chat — streams NDJSON ChatEvents (BUILD_SPEC §10.4). */
export const POST = route(async (req) => {
  const claims = await requireAuth(req);
  const body = await parseJson(req, chatRequestSchema);
  const db = await getDb();
  const access = await requireTripMember(db, claims, body.tripId);
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ChatEvent) => controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
      try {
        for await (const e of runAvniTurn(db, {
          trip: access.trip,
          profileId: claims.sub,
          member: access.member,
          staff: access.staff,
          req: body,
        }))
          send(e);
      } catch (err) {
        console.error('[avni] stream failed', err);
        send({ type: 'error', message: 'Something went wrong.' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    },
  });
});
