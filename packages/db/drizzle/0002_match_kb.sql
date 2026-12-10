-- Top-k knowledge-base chunks: global chunks + chunks for the given trip, by cosine similarity.
CREATE OR REPLACE FUNCTION match_kb(query vector(768), trip uuid, k int)
RETURNS TABLE (id uuid, source text, trip_id uuid, title text, content text, is_sample boolean, similarity double precision)
LANGUAGE sql STABLE AS $$
  SELECT c.id, c.source, c.trip_id, c.title, c.content, c.is_sample, 1 - (c.embedding <=> query) AS similarity
  FROM kb_chunks c
  WHERE c.embedding IS NOT NULL AND (c.trip_id IS NULL OR c.trip_id = trip)
  ORDER BY c.embedding <=> query
  LIMIT k;
$$;
