import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The desktop list's Pinned and Recent groups are cards inside a scrolling flex column. A card that clips its corners has
// no minimum height there, so it shrank to fit the column and cut its last rows off. The cards must not shrink.
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/messages.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('desktop Messages list cards', () => {
  it('a card that clips its corners never shrinks in the scrolling list', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.trim() === '[data-ch-ms-v2] .ch-ms-rail .ch-ms-sec');
    const clipping = rules.filter((m) => /overflow:\s*hidden/.test(m[2]!));
    expect(clipping.length).toBeGreaterThan(0);
    for (const m of clipping) expect(m[2]).toMatch(/flex:\s*none/);
  });
});
