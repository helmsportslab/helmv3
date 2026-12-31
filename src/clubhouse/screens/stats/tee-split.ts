export interface TeeDrives {
  fairwayOpportunities: number;
  fairwaysHit: number;
  missLeftCount: number;
  missRightCount: number;
}
export interface TeePart {
  key: 'left' | 'fairway' | 'right' | 'other';
  label: string;
  /** Its part of the drives, unrounded: the width it is drawn at. */
  share: number;
  /** The whole percent it says. */
  p: number;
  cls: string;
}

/**
 * Where the drives finished, as parts that add to 100. The fairway part is the "Fairways hit" headline's own figure (one decimal, then
 * whole, as the calculator and the card round it), and the misses share what is left by largest remainder. A miss logged with no side is
 * its own part, last: it was never left or right. With none, it isn't there.
 */
export function teeSplit(s: TeeDrives): TeePart[] {
  const total = s.fairwayOpportunities;
  if (!(total > 0)) return [];
  const other = Math.max(0, total - s.fairwaysHit - s.missLeftCount - s.missRightCount);
  const fairway = Math.round(Math.round((s.fairwaysHit / total) * 1000) / 10);
  const [left, right, rest] = splitWhole([s.missLeftCount, s.missRightCount, other], 100 - fairway) as [number, number, number];
  const share = (n: number) => (n / total) * 100;
  return [
    { key: 'left', label: 'Left', share: share(s.missLeftCount), p: left, cls: 'ch-shs-fill-flat' },
    { key: 'fairway', label: 'Fairway', share: share(s.fairwaysHit), p: fairway, cls: 'ch-shs-fill-gain' },
    { key: 'right', label: 'Right', share: share(s.missRightCount), p: right, cls: 'ch-shs-fill-miss' },
    ...(other > 0 ? [{ key: 'other' as const, label: 'Missed, side not logged', share: share(other), p: rest, cls: 'ch-shs-fill-unsided' }] : []),
  ];
}

/** `whole` points shared out between counts by largest remainder; a tie goes to the earlier count. */
function splitWhole(counts: readonly number[], whole: number): number[] {
  const sum = counts.reduce((a, b) => a + b, 0);
  if (sum === 0) return counts.map(() => 0);
  const exact = counts.map((n) => (n / sum) * whole);
  const out = exact.map(Math.floor);
  const order = exact.map((v, i) => ({ i, rem: v - Math.floor(v) })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (let spare = whole - out.reduce((a, b) => a + b, 0), k = 0; spare > 0; spare--, k++) out[order[k % order.length]!.i]! += 1;
  return out;
}
