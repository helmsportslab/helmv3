/**
 * Whole-number percentages for a set of shares shown together, by largest remainder, so they add to exactly 100
 * (coach audit 13 Nov: Left 20 + Fairway 60 + Right 19, first putts 102%). `values` are counts or percentages; each is
 * taken as its part of their sum. A tie on the remainder goes to the earlier value. An all-zero set stays all zero.
 */
export function roundShares(values: readonly number[]): number[] {
  const total = values.reduce((a, b) => a + Math.max(0, b), 0);
  if (!(total > 0)) return values.map(() => 0);
  return largestRemainder(values.map((v) => (Math.max(0, v) / total) * 100), 100);
}

/** Whole numbers for `exact`, which sums to `whole`: floors, then the spare points to the largest remainders. */
function largestRemainder(exact: readonly number[], whole: number): number[] {
  const out = exact.map(Math.floor);
  let spare = whole - out.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, rem: v - Math.floor(v) })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (spare <= 0) break;
    out[i]! += 1;
    spare -= 1;
  }
  return out;
}

/**
 * Whole-number percentages for a whole whose `lead` is also printed on its own, as a headline: the lead keeps its own rounding,
 * so the headline and the split never read a point apart, and what is left of 100 is shared by largest remainder over the others
 * and, last, the rest of the whole that none of them names. Everything returned adds to 100 when `total` is over 0.
 */
export function roundAround(lead: number, others: readonly number[], total: number): { lead: number; others: number[]; rest: number } {
  if (!(total > 0)) return { lead: 0, others: others.map(() => 0), rest: 0 };
  const rest = Math.max(0, total - Math.max(0, lead) - others.reduce((a, b) => a + Math.max(0, b), 0));
  const leadPct = Math.max(0, Math.min(100, Math.round((lead / total) * 100)));
  const parts = [...others, rest].map((v) => Math.max(0, v));
  const sum = parts.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return { lead: leadPct, others: others.map(() => 0), rest: 0 };
  const out = largestRemainder(parts.map((v) => (v / sum) * (100 - leadPct)), 100 - leadPct);
  return { lead: leadPct, others: out.slice(0, -1), rest: out[out.length - 1]! };
}
