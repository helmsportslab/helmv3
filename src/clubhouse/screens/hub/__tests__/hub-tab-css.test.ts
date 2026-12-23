import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tokenHex, type Theme } from '../../../__tests__/_tokens';

/** Team Hub's look rules that a later edit could quietly undo (HUB and EAR causes, Dec 2026). */
const css = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse/styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (sheet: string, selector: string) => sheet.split('}').find((r) => r.split('{')[0]!.trim() === selector)?.split('{')[1] ?? '';

const lin = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lum = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('Team Hub styles', () => {
  const hub = css('team-hub.css');

  it('a post’s file count has a line of its own, clear of the readers’ faces', () => {
    expect(rule(hub, '.ch-hn-files')).toMatch(/display: flex;/);
  });

  it('the empty part of a progress bar holds 3:1 on the card in both themes, and every bar uses it', () => {
    for (const theme of ['light', 'dark'] as Theme[]) {
      expect(ratio(tokenHex('ch-hn-track', theme), tokenHex('ch-hn-card', theme)), theme).toBeGreaterThanOrEqual(3);
    }
    for (const bar of ['.ch-hn-meter__bar', '.ch-hn-track', '.ch-hn-prog']) {
      expect(rule(hub, bar), bar).toMatch(/background: var\(--ch-hn-track\);/);
    }
  });

  it('corners and gaps come from the scale, never a pixel value', () => {
    const fixed = [...hub.matchAll(/(?:border-radius|(?<![\w-])gap|row-gap|column-gap):\s*[^;]*\d+px[^;]*;/g)].map((x) => x[0]);
    expect(fixed).toEqual([]);
  });

  it('the phone’s tabs reach 44pt to the finger', () => {
    expect(css('controls.css')).toMatch(/\.ch-seg__b[^{]*\)::after \{[^}]*inset: min\(0px, calc\(50% - 22px\)\);/);
  });
});
