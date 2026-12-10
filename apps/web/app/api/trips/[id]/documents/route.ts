import { requireTripMember } from '@/lib/auth/access';
import { requireAuth } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { badRequest, json, route, type Params } from '@/lib/http';
import { and, eq } from 'drizzle-orm';
import { documents, tripMembers } from '@ht/db';
import { DOCUMENT_KINDS, type DocumentKind } from '@ht/shared';
import { adapters } from '@/lib/adapters';
import { bumpPackVersion, getDocuments } from '@/lib/services/pack';

export const GET = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const db = await getDb();
  await requireTripMember(db, await requireAuth(req), id);
  return json({ documents: await getDocuments(db, id) });
});

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/heic', 'application/pdf'];

/** Upload a document (multipart: file, kind, memberId?, title?). Stored via the storage adapter. */
export const POST = route<Params<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const db = await getDb();
  await requireTripMember(db, await requireAuth(req), id);
  const form = await req.formData();
  const file = form.get('file');
  const kind = String(form.get('kind') ?? 'other') as DocumentKind;
  const memberId = form.get('memberId') ? String(form.get('memberId')) : null;
  if (!(file instanceof Blob)) throw badRequest('Attach a file.');
  if (!DOCUMENT_KINDS.includes(kind)) throw badRequest('Unknown document type.');
  if (file.size > MAX_BYTES) throw badRequest('That file is too big (max 8 MB).');
  if (!ALLOWED.includes(file.type)) throw badRequest('Please upload a photo or PDF.');
  if (memberId) {
    const [m] = await db
      .select()
      .from(tripMembers)
      .where(and(eq(tripMembers.id, memberId), eq(tripMembers.tripId, id)));
    if (!m) throw badRequest('Unknown traveller.');
  }
  const fileId = await adapters().storage.put(
    `trips/${id}/${kind}-${Date.now()}`,
    Buffer.from(await file.arrayBuffer()),
    file.type,
  );
  const [doc] = await db
    .insert(documents)
    .values({
      tripId: id,
      memberId,
      kind,
      title: String(form.get('title') ?? (kind === 'passport' ? 'Passport' : 'Document')),
      fileId,
    })
    .returning();
  await bumpPackVersion(db, id);
  return json(
    { document: { ...doc, url: await adapters().storage.signedUrl(fileId, 3600) } },
    { status: 201 },
  );
});
