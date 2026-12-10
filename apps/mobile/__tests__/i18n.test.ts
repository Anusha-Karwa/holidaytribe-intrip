import en from '../locales/en.json';
import hi from '../locales/hi.json';

const flat = (o: Record<string, unknown>, p = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' ? flat(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`],
  );

test('EN and HI have the same keys', () => {
  expect(flat(hi).sort()).toEqual(flat(en).sort());
});

test('no empty strings', () => {
  const vals = (o: Record<string, unknown>): unknown[] =>
    Object.values(o).flatMap((v) => (v && typeof v === 'object' ? vals(v as Record<string, unknown>) : [v]));
  expect(vals(en).filter((v) => v === '')).toEqual([]);
  expect(vals(hi).filter((v) => v === '')).toEqual([]);
});

test('every feedback tag chip has EN + HI copy', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { FEEDBACK_TAGS, INDIA_TAGS } = require('@ht/shared') as typeof import('@ht/shared');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { tagKey } = require('../src/features/feedback') as typeof import('../src/features/feedback');
  const all = [...Object.values(FEEDBACK_TAGS).flatMap((s) => [...s.positive, ...s.negative]), ...INDIA_TAGS];
  const enTags = (en as { feedbackTags: Record<string, string> }).feedbackTags;
  const hiTags = (hi as { feedbackTags: Record<string, string> }).feedbackTags;
  for (const tag of all) {
    expect(enTags[tagKey(tag)]).toBe(tag);
    expect(hiTags[tagKey(tag)]).toBeTruthy();
  }
});
