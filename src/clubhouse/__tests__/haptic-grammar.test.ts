import { describe, expect, it } from 'vitest';
import { hits, ROOT, walk } from './_scan';

/**
 * CONS-25: the haptic grammar holds (lib/haptics.ts, UI Constitution Article XX). `commit` is the heavy one, kept for a
 * sheet settling and a shot logged; the bell and pull-to-refresh no longer use it (haptics pass, 13 Dec 2026).
 */
const ALLOWED = new Set(['lib/sheet-drag.ts', 'screens/rounds/track/ShotEntry.tsx']);

describe('haptic grammar (CONS-25)', () => {
  const files = () => walk(ROOT, /\.tsx?$/).filter((f) => !f.includes('__tests__'));

  it('a confirm opens silent: no warning hook or effect as a question opens (Article XX)', () => {
    expect(hits(/useWarnOnOpen|if \(open(?: && warn)?\) haptic\('warning'\)/, files())).toEqual([]);
  });

  it("haptic('commit') only for a settle, a shot logged and pull-to-refresh", () => {
    const files = walk(ROOT, /\.tsx?$/).filter((f) => !f.includes('__tests__'));
    expect(hits(/haptic\(['"]commit['"]\)|feel=["']commit["']/, files).filter((h) => !ALLOWED.has(h.file))).toEqual([]);
  });
});
