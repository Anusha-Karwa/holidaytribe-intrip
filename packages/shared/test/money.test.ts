import { describe, expect, it } from 'vitest';
import { formatINR, formatINRDiff, paiseToRupees, rupeesToPaise, sumPaise } from '../src/money';

describe('money', () => {
  it('formats whole rupees without decimals', () => {
    expect(formatINR(420000)).toBe('₹4,200');
  });
  it('uses Indian digit grouping', () => {
    expect(formatINR(15000000)).toBe('₹1,50,000');
    expect(formatINR(50000000)).toBe('₹5,00,000');
  });
  it('shows paise when not whole', () => {
    expect(formatINR(420050)).toBe('₹4,200.50');
  });
  it('formats zero', () => {
    expect(formatINR(0)).toBe('₹0');
  });
  it('formats signed diffs', () => {
    expect(formatINRDiff(420000)).toBe('+₹4,200');
    expect(formatINRDiff(-350000)).toBe('−₹3,500');
    expect(formatINRDiff(0)).toBe('₹0');
  });
  it('rejects non-integer paise', () => {
    expect(() => formatINR(10.5)).toThrow(TypeError);
  });
  it('converts rupees and paise', () => {
    expect(rupeesToPaise(899)).toBe(89900);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(paiseToRupees(89900)).toBe(899);
  });
  it('sums paise', () => {
    expect(sumPaise([100, 200, 300])).toBe(600);
  });
});
