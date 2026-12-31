import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tournaments-desk.css'), 'utf8');
const rule = (selector: string) => {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};

describe('event desk hole grid columns', () => {
  it('keeps a nine out of the grid: its holes are the row’s columns, and the row’s cell rule cannot outrank that', () => {
    // `.ch-tour-desk-hg__row > span` (a class and an element) makes every direct span a 32px cell. A nine named by its
    // class alone lost to it, became one cell and stacked its nine holes on top of each other.
    expect(rule('.ch-tour-desk-hg__row > .ch-tour-desk-hg__nine')).toMatch(/display:\s*contents/);
    expect(css).not.toMatch(/^\.ch-tour-desk-hg__nine \{/m);
  });
});

describe('event desk round switch', () => {
  it('scrolls inside its own line when the rounds run past a phone, and never squeezes a key', () => {
    // Approved look (coach Home, docs/clubhouse/SCREEN-RECIPE.md): the one Segmented replaces the page's own pills, so its
    // keys keep the shared 44 reach. The scroller leaves 4 round it, or the focus ring is cut.
    const box = rule('.ch-tour-desk-rounds');
    expect(box).toMatch(/overflow-x:\s*auto/);
    expect(box).toMatch(/margin:\s*-4px/);
    expect(box).toMatch(/padding:\s*4px/);
    expect(rule('.ch-tour-desk-rounds > .ch-seg')).toMatch(/flex:\s*none/);
    expect(css).not.toMatch(/ch-tour-desk-pill/);
  });
});

describe('event desk hole grid type on a phone', () => {
  it('the Team vs par averages are the 12 role, never under the phone’s floor (F-0024)', () => {
    const heat = rule('.ch-tour-desk-hg.is-phone .ch-tour-desk-heat');
    expect(heat).toMatch(/font:\s*var\(--ch-type-caption\);\s*font-weight:\s*var\(--ch-fw-600\)/);
    expect(heat).toMatch(/letter-spacing:\s*var\(--ch-track-12\)/);
  });
});

describe('event desk notes', () => {
  it('keep their 8 over them: the rule names two classes, so the root’s paragraph reset cannot zero it', () => {
    expect(rule('.ch-tour-desk .ch-tour-desk-note')).toMatch(/margin:\s*8px 0 0/);
    expect(css).not.toMatch(/^\.ch-tour-desk-note \{/m);
  });
});

describe('event desk hole grid colours', () => {
  it('draws the Team vs par row under par in the score-under red (D-42), never the chart gain green', () => {
    const under = rule('.ch-tour-desk-heat.is-under');
    expect(under).toMatch(/background:\s*var\(--ch-score-under-bg\)/);
    expect(under).toMatch(/color:\s*var\(--ch-score-under\)/);
    expect(under).not.toMatch(/--ch-chart-gain/);
  });
});

describe('event desk Who counted at the largest text', () => {
  it('its columns grow with their words, and the table scrolls in its card instead of drawing over itself', () => {
    const row = rule('.ch-tour-desk-ct.is-phone .ch-tour-desk-ct__row');
    expect(row).toMatch(/--ch-tour-desk-k:\s*var\(--ch-type-scale-read, 1\)/);
    expect(row).toMatch(/min-width:\s*calc\(.*var\(--ch-tour-desk-k\)\)/);
  });

  it('a tab’s cards fade only once a tab is picked: the first paint is still', () => {
    expect(css).toMatch(/\.ch-tour-desk-panel\[data-swapped\] > \* \{\s*animation: ch-in/);
    expect(css).not.toMatch(/\.ch-tour-desk-panel > \* \{\s*animation/);
  });
});
