// Amounts and percentage points use two decimal places. The payer keeps the remainder.
export type SplitMode = 'equal' | 'percent' | 'amount';
export function allocate(total: number, mode: SplitMode, values: number[]): number[] | null {
  const cents = Math.round(total * 100);
  if (!Number.isSafeInteger(cents) || !values.length || values.length > 20) return null;
  const weights = values.map((value) => Math.round(value * 100));
  if (
    mode !== 'equal' &&
    values.some((v, i) => !Number.isSafeInteger(weights[i]) || weights[i] <= 0 || weights[i] / 100 !== v)
  )
    return null;
  const sum = weights.reduce((a, b) => a + b, 0);
  if (mode === 'percent' && sum >= 10000) return null;
  if (mode === 'amount' && sum >= cents) return null;
  const parts =
    mode === 'amount'
      ? [cents - sum, ...weights]
      : mode === 'equal'
        ? Array<number>(values.length + 1).fill(1)
        : [10000 - sum, ...weights];
  if (mode === 'amount') return parts;
  const divisor = mode === 'equal' ? parts.length : 10000;
  // Largest remainders first, stable ties go to the payer then invitation order.
  const products = parts.map((x) => x * cents);
  if (products.some((n) => !Number.isSafeInteger(n))) return null;
  const rounded = products.map((n) => Math.floor(n / divisor));
  const left = cents - rounded.reduce((a, b) => a + b, 0);
  const order = products.map((_, i) => i).sort((a, b) => (products[b] % divisor) - (products[a] % divisor));
  for (const i of order.slice(0, left)) rounded[i]++;
  return rounded.every((x) => x > 0) ? rounded : null;
}
