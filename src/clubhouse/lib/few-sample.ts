/**
 * When a figure rests on too little to be read as a figure, in one rule for every chart Ask draws (owner, 21 Dec 2026: a line fell
 * from 50% to 0% without saying the round held two putts). The mark itself says it: hollow instead of filled, with its count beside
 * it, and a line under the chart says what hollow means. Nothing is hidden and no figure changes.
 */

/** Fewer putts, shots, holes or chances than this and a rate or an average is noise (CAPABILITIES D6). */
export const FEW_ATTEMPTS = 5;
/** Fewer rounds or events than this and a per-round figure is one afternoon. */
export const FEW_ROUNDS = 3;

/** What the figure is short of: said in the key under the chart. */
export type Few = 'attempts' | 'rounds';

/** Whether a figure over `size` of `unit` rests on too few to read, and of what. Null when it does not, or when the read gave no sample. */
export function fewOf(size: number, unit: 'rounds' | 'shots' | 'attempts' | 'holes' | 'events' | 'players'): Few | null {
  if (!(size > 0) || unit === 'players') return null;
  if (unit === 'rounds' || unit === 'events') return size < FEW_ROUNDS ? 'rounds' : null;
  return size < FEW_ATTEMPTS ? 'attempts' : null;
}

/** "0 of 2" for a rate, "from 2" for anything else: the count a hollow point prints beside itself. */
export function fewCount(value: number, size: number, rate: boolean): string {
  return rate ? `${Math.round((value / 100) * size)} of ${size}` : `from ${size}`;
}

/** The key under a chart with hollow marks: "Hollow: fewer than 5 attempts." Null when every mark is filled. */
export function fewKey(found: ReadonlyArray<Few | null | undefined>): string | null {
  const attempts = found.includes('attempts');
  const rounds = found.includes('rounds');
  if (!attempts && !rounds) return null;
  return `Hollow: fewer than ${[attempts ? `${FEW_ATTEMPTS} attempts` : null, rounds ? `${FEW_ROUNDS} rounds` : null].filter(Boolean).join(' or ')}`;
}
