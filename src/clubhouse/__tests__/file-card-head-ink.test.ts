import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { tokenHex, type Theme } from './_tokens';

/**
 * The player file's cards are the shared white Tile (screen refresh, 30 Dec 2026; they were a deep green bar). What sits in a
 * head takes the card's own inks: the "Only you" label once kept one ground's ink on the other at 1.23:1 (24 Nov 2026).
 */
const root = postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles/coachhelm-file.css'), 'utf8'));
const color = (selector: string): string | undefined => {
  let found: string | undefined;
  root.walkRules((r) => {
    if (r.selectors.includes(selector)) r.walkDecls('color', (d) => { found = d.value; });
  });
  return found;
};
const lum = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

describe('player file card head inks', () => {
  it('the "Only you" label takes the card\'s secondary ink, and no rule gives it a green bar\'s ink', () => {
    expect(color('.ch-hf .vis')).toBe('var(--ch-hf-a-ink-2)');
    expect(color('.ch-hf')).toBe('var(--ch-hf-a-ink)');
    const strays: string[] = [];
    root.walkRules((r) => {
      if (!/\.vis\b|\.card__h/.test(r.selector)) return;
      r.walkDecls('color', (d) => {
        if (/feature-ink|on-green/.test(d.value)) strays.push(r.selector);
      });
    });
    expect(strays).toEqual([]);
  });

  it('the label holds 4.5:1 on the card in both themes', () => {
    for (const theme of ['light', 'dark'] as Theme[]) {
      const [hi, lo] = [lum(tokenHex('ch-text-secondary', theme)), lum(tokenHex('ch-card-bg', theme))].sort((x, y) => y - x);
      expect((hi! + 0.05) / (lo! + 0.05), theme).toBeGreaterThanOrEqual(4.5);
    }
  });
});
