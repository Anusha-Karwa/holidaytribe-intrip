import { sql } from 'drizzle-orm';
import type { Db } from './client';
import { extractRows } from './migrate';

export interface KbMatch {
  id: string;
  source: string;
  tripId: string | null;
  title: string | null;
  content: string;
  isSample: boolean;
  similarity: number;
}

/** Top-k knowledge-base chunks for this trip + global chunks, by cosine similarity (pgvector, HNSW). */
export async function matchKb(db: Db, query: number[], tripId: string | null, k = 6): Promise<KbMatch[]> {
  const vec = `[${query.join(',')}]`;
  const res = await db.execute(sql`SELECT * FROM match_kb(${vec}::vector, ${tripId}::uuid, ${k})`);
  return extractRows<Record<string, unknown>>(res).map((r) => ({
    id: String(r.id),
    source: String(r.source),
    tripId: (r.trip_id as string | null) ?? null,
    title: (r.title as string | null) ?? null,
    content: String(r.content),
    isSample: Boolean(r.is_sample),
    similarity: Number(r.similarity),
  }));
}
