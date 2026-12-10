import { describe, expect, it } from 'vitest';
import { chunkText, cosine, hashEmbed } from '../src/kbText';

describe('chunkText', () => {
  it('keeps short text as one chunk', () => {
    expect(chunkText('hello world')).toEqual(['hello world']);
  });
  it('splits long text into overlapping chunks of at most size', () => {
    const text = Array.from({ length: 300 }, (_, i) => `word${i}`).join(' ');
    const chunks = chunkText(text, 500, 50);
    expect(chunks.length).toBeGreaterThan(3);
    chunks.forEach((c) => expect(c.length).toBeLessThanOrEqual(500));
    // overlap: the start of chunk 2 appears at the end of chunk 1
    expect(
      chunks[0]!.endsWith(chunks[1]!.split(' ')[0]!) || chunks[0]!.includes(chunks[1]!.split(' ')[0]!),
    ).toBe(true);
  });
  it('returns nothing for empty text', () => {
    expect(chunkText('   ')).toEqual([]);
  });
});

describe('hashEmbed', () => {
  it('is deterministic, 768-d and unit length', () => {
    const a = hashEmbed('Veg food in Ubud');
    expect(a).toHaveLength(768);
    expect(hashEmbed('Veg food in Ubud')).toEqual(a);
    expect(Math.hypot(...a)).toBeCloseTo(1, 6);
  });
  it('ranks related text above unrelated text', () => {
    const q = hashEmbed('vegetarian food Ubud');
    const related = hashEmbed('Pure vegetarian Indian food restaurants in Ubud');
    const unrelated = hashEmbed('Baggage allowance on the return flight is 30 kg');
    expect(cosine(q, related)).toBeGreaterThan(cosine(q, unrelated));
  });
});
