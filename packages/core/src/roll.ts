// When a figure changes, which of its digits roll and when (both apps' RollingNumber). The rightmost digit
// that changes moves first and each changed digit to its left follows 100 ms later; digits that stay put
// don't count, so "CA$535.00" → "CA$310.00" starts at once instead of waiting behind ".00".

export const ROLL_STAGGER_MS = 100;

/**
 * The delay for each character of `next` (by index), counted over the digits that differ from `prev`.
 * Characters that don't change get 0. The two figures are lined up from the right, as they are drawn (both
 * apps key a figure's characters by their place from the right), so "980 km" → "1,234 km" rolls the last
 * three digits and the new ones roll in from 0.
 */
export function rollDelays(prev: string, next: string): number[] {
  const a = [...prev];
  const b = [...next];
  const delays = b.map(() => 0);
  const shift = a.length - b.length;
  let k = 0;
  for (let i = b.length - 1; i >= 0; i--) {
    if (/[0-9]/.test(b[i]) && a[i + shift] !== b[i]) delays[i] = ROLL_STAGGER_MS * k++;
  }
  return delays;
}

/**
 * A figure as [what comes before its number, the number (first digit to last), what comes after]:
 * "CA$1,234.50" → ["CA$", "1,234.50", ""], "980 km" → ["", "980", " km"]. Only the numbers are lined up
 * when a figure changes (rollDelays over them), so a currency in front never slides out with a digit.
 * Without a digit it is all "before".
 */
export function splitFigure(text: string): [string, string, string] {
  const m = /^(\D*)(\d(?:[\s\S]*\d)?)?(\D*)$/.exec(text);
  return m && m[2] ? [m[1], m[2], m[3]] : [text, "", ""];
}
