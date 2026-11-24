// When a figure changes, which of its digits roll and when (both apps' RollingNumber). The rightmost digit
// that changes moves first and each changed digit to its left follows 100 ms later; digits that stay put
// don't count, so "CA$535.00" → "CA$310.00" starts at once instead of waiting behind ".00".

export const ROLL_STAGGER_MS = 100;

/**
 * The delay for each character of `next` (by index), counted over the digits that differ from `prev`.
 * Characters that don't change get 0. When the length changes the figure is redrawn, not rolled: all 0.
 */
export function rollDelays(prev: string, next: string): number[] {
  const a = [...prev];
  const b = [...next];
  const delays = b.map(() => 0);
  if (a.length !== b.length) return delays;
  let k = 0;
  for (let i = b.length - 1; i >= 0; i--) {
    if (/[0-9]/.test(b[i]) && a[i] !== b[i]) delays[i] = ROLL_STAGGER_MS * k++;
  }
  return delays;
}
