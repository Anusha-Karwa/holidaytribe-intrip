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
