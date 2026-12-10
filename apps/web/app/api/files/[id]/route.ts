import { eq } from 'drizzle-orm';
import { fileBlobs } from '@ht/db';
import { verifyFileSignature } from '@/lib/adapters/mock';
import { getDb } from '@/lib/db';
import { forbidden, notFound, route, type Params } from '@/lib/http';

/** Mock storage: serves file_blobs only through signed, short-lived URLs (DPDP: documents never public). */
export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const url = new URL(req.url);
  if (!verifyFileSignature(id, url.searchParams.get('exp'), url.searchParams.get('sig')))
    throw forbidden('This link has expired.');
  const [f] = await (await getDb()).select().from(fileBlobs).where(eq(fileBlobs.id, id)).limit(1);
  if (!f) throw notFound();
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      'content-type': f.contentType,
      'content-length': String(f.size),
      'cache-control': 'private, max-age=3600',
      ...(f.filename ? { 'content-disposition': `inline; filename="${f.filename}"` } : {}),
    },
  });
});
