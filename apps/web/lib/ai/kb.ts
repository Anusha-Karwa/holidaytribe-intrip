import { sql } from 'drizzle-orm';
import { kbChunks, matchKb, type Db } from '@ht/db';
import { hashEmbed } from '@ht/shared';
import { adapters } from '../adapters';
import { env } from '../env';

const MOCK_EMBED_MODEL = 'mock-hash-v1';

/** The model the stored chunks were embedded with (query vectors must come from the same model). */
async function storedEmbedModel(db: Db): Promise<string | null> {
  const [row] = await db.select({ m: kbChunks.embeddingModel }).from(kbChunks).limit(1);
  return row?.m ?? null;
}

/** Embed a query in the same space as the stored chunks: hash for the seeded mock KB, Gemini once re-embedded. */
export async function embedQuery(db: Db, text: string): Promise<number[]> {
  const model = await storedEmbedModel(db);
  if (!model || model === MOCK_EMBED_MODEL || adapters().llm.name !== 'gemini') return hashEmbed(text);
  const [v] = await adapters().llm.embed([text]);
  return v ?? hashEmbed(text);
}

export async function searchKb(db: Db, query: string, tripId: string | null, k = 6) {
  return matchKb(db, await embedQuery(db, query), tripId, k);
}

/**
 * Re-embed every chunk with the configured Gemini embedding model (run once after adding GEMINI_API_KEY).
 * Batches of 50; returns how many chunks were updated.
 */
export async function reembedKb(db: Db): Promise<number> {
  const llm = adapters().llm;
  if (llm.name !== 'gemini')
    throw new Error('Set GEMINI_API_KEY and MOCK_LLM=false to re-embed the knowledge base.');
  const model = env().GEMINI_EMBED_MODEL;
  const rows = await db
    .select({ id: kbChunks.id, content: kbChunks.content, embeddingModel: kbChunks.embeddingModel })
    .from(kbChunks)
    .where(sql`${kbChunks.embeddingModel} IS DISTINCT FROM ${model}`);
  let n = 0;
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50);
    const vecs = await llm.embed(batch.map((r) => r.content));
    for (let j = 0; j < batch.length; j++) {
      await db
        .update(kbChunks)
        .set({ embedding: vecs[j]!, embeddingModel: model })
        .where(sql`${kbChunks.id} = ${batch[j]!.id}`);
      n++;
    }
  }
  return n;
}
