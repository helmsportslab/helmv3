/**
 * The number a read is compared with, as a line of text prints it: strokes to
 * two decimals, because a tenth of a stroke is most of what these reads are
 * about, and everything else to one. Trailing zeros are left off.
 */
export function comparisonNumber(value: number, unit: string | undefined): string {
  return String(Number(value.toFixed(unit === 'strokes' ? 2 : 1)));
}
