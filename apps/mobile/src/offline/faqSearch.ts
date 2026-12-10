import Fuse from 'fuse.js';
import type { FaqEntry } from './types';

/** Offline FAQ engine: fuzzy search over generated Q&A pairs (BUILD_SPEC §10.6). */
export function createFaqSearch(faq: FaqEntry[]) {
  const fuse = new Fuse(faq, {
    keys: [
      { name: 'q', weight: 0.6 },
      { name: 'keywords', weight: 0.4 },
    ],
    threshold: 0.45,
    ignoreLocation: true,
    includeScore: true,
  });
  return (query: string, limit = 3) => fuse.search(query.slice(0, 120), { limit }).map((r) => r.item);
}
