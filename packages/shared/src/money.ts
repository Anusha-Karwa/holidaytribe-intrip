/** Money is always integer paise. 1 rupee = 100 paise. */
const fmtWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const fmtFraction = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function assertPaise(paise: number): void {
  if (!Number.isInteger(paise)) throw new TypeError(`Money must be integer paise, got ${paise}`);
}

/** "₹4,200" for whole rupees, "₹4,200.50" otherwise. Indian digit grouping (₹1,50,000). */
export function formatINR(paise: number): string {
  assertPaise(paise);
  const rupees = paise / 100;
  return paise % 100 === 0 ? fmtWhole.format(rupees) : fmtFraction.format(rupees);
}

/** Signed difference for price cards: "+₹4,200", "−₹3,500", "₹0". */
export function formatINRDiff(paise: number): string {
  assertPaise(paise);
  if (paise === 0) return formatINR(0);
  return (paise > 0 ? '+' : '−') + formatINR(Math.abs(paise));
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  assertPaise(paise);
  return paise / 100;
}

export function sumPaise(values: readonly number[]): number {
  return values.reduce((a, b) => {
    assertPaise(b);
    return a + b;
  }, 0);
}
