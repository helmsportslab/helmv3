import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Picture check, 31 Dec 2026: on an iPhone a plan row grew to its longest line, so its card cut off "Ended" and the chevron; on a
// player's desk the next practice stood inset from the week above it, its cards stretched to the height of the list beside them.
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/practice.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (selector: string): string => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf('}', at));
};

describe('Practice: a plan row fits its card', () => {
  it('the list and the row’s words are held to the card’s width, not their longest line', () => {
    expect(rule('.ch-prc-rows,\n.ch-prc-list')).toContain('grid-template-columns: minmax(0, 1fr)');
    expect(rule('.ch-prc-row__m')).toContain('grid-template-columns: minmax(0, 1fr)');
  });
  it('a long name wraps and its state is never squeezed', () => {
    expect(rule('.ch-prc-rows .ch-prc-row__top b')).toContain('white-space: normal');
    expect(rule('.ch-prc-row__top > :not(b)')).toContain('flex: none');
  });
});

describe('Practice: the player’s next practice on a desk', () => {
  it('starts on the page’s edge and keeps its own height beside a taller list', () => {
    const r = rule('.ch-prc .ch-prc-today');
    expect(r).toContain('margin-inline: 0');
    expect(r).toContain('align-content: start');
  });
});
