import { describe, expect, it } from 'vitest';
import { hits, ROOT, walk } from './_scan';

/**
 * CONS-25: the haptic grammar holds (lib/haptics.ts, UI Constitution Article XX). `commit` is the medium one, kept for a
 * shot logged or a row picked up (RD-011); the bell and pull-to-refresh no longer use it (haptics pass, 13 Dec 2026), and a sheet dragged shut lands
 * on the soft `settle` (haptics v2, the same day).
 */
const ALLOWED = new Set(['screens/rounds/track/ShotEntry.tsx', 'screens/practice/builder/useRowReorder.ts']);

describe('haptic grammar (CONS-25)', () => {
  const files = () => walk(ROOT, /\.tsx?$/).filter((f) => !f.includes('__tests__'));

  it('a confirm opens silent: no warning hook or effect as a question opens (Article XX)', () => {
    expect(hits(/useWarnOnOpen|if \(open(?: && warn)?\) haptic\('warning'\)/, files())).toEqual([]);
  });

  it("haptic('commit') only for a shot logged or a row picked up", () => {
    const files = walk(ROOT, /\.tsx?$/).filter((f) => !f.includes('__tests__'));
    expect(hits(/haptic\(['"]commit['"]\)|feel=["']commit["']/, files).filter((h) => !ALLOWED.has(h.file))).toEqual([]);
  });
});
