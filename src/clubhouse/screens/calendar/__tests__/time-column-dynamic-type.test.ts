import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Calendar tab scout (2026-12-03): the phone Day row's time column was a fixed 44px, so at a larger Dynamic Type its
 * times ("10:00", "12 AM") ran out of it. It grows with the type scale (--ch-type-k). CAL-10 (owner pick, 2026-12-03):
 * 60 type units, so the end line with its half ("→ 12:00 AM") fits, and a time never wraps.
 */
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/calendar.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const bodies = (sel: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.replace(/\s+/g, ' ').trim() === sel).map((m) => m[2]!);

describe('the phone Day row’s time column follows Dynamic Type', () => {
  // 64, not 60, since the approved Calendar (design A, 30 Dec 2026).
  // The rail holds a seat with the event's picture since 1 Jan 2027, so its width is named; the time's is the same.
  it('is 64 type units wide, not a fixed width', () => {
    const cols = bodies('.ch-calm-ev').map((b) => /grid-template-columns:\s*([^;]+);/.exec(b)?.[1]?.trim()).filter(Boolean);
    expect(cols).toEqual(['calc(64 * var(--ch-type-k)) var(--ch-calm-rail, 14px) minmax(0, 1fr) auto']);
  });

  it('never wraps a time, on the Day row or the List row', () => {
    expect(bodies('.ch-calm-ev__t').some((b) => /white-space:\s*nowrap/.test(b))).toBe(true);
    expect(bodies('.ch-ag__t').some((b) => /white-space:\s*nowrap/.test(b))).toBe(true);
  });

  // The joined Calendar (31 Dec 2026): "1 not accepted" grew at the reading scale, ran past a 320 screen in the List, and left a
  // Day row's name one letter a line.
  it('keeps “1 not accepted” at the row’s own scale, and under the name where the row is narrow', () => {
    const out = bodies('.ch-calm :is(.ch-ag__out, .ch-calm-ev__out)').join();
    expect(out).toContain('font: var(--ch-type-13-medium)');
    const narrow = css.slice(css.indexOf('@container ch-dayrows'));
    expect(narrow.slice(0, 900)).toMatch(/\.ch-calm-ev__b ~ :is\(\.ch-badge, \.ch-calm-ev__out\) \{ grid-area: 2 \/ 3;/);
  });
});
