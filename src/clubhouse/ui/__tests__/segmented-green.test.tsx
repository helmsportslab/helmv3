import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { tokenHex } from '../../__tests__/_tokens';
import { Segmented } from '../Segmented';

/** The view switch on green (the Calendar plan's shared change, 30 Dec 2026): Segmented `on="green"`. */

const VIEWS = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }] as const;
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/controls.css'), 'utf8');
const tokens = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');

type RGB = number[];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (c: RGB) => c.map((v) => v / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: RGB, b: RGB) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
/** An ivory-over-green token ("rgb(244 241 232 / 0.14)") laid over a ground. */
const laid = (name: string, ground: RGB): RGB => {
  const m = tokens.match(new RegExp(`--${name}: rgb\\((\\d+) (\\d+) (\\d+) / ([\\d.]+)\\)`))!;
  return [1, 2, 3].map((i) => Number(m[i]) * Number(m[4]) + ground[i - 1]! * (1 - Number(m[4])));
};

afterEach(cleanup);

describe('Segmented on green', () => {
  it('is opt-in: the page switch keeps its classes', () => {
    render(<Segmented label="View" value="day" options={VIEWS} onChange={() => {}} size="sm" />);
    expect(screen.getByRole('radiogroup').className).toBe('ch-seg ch-well ch-seg--sm');
  });

  it('takes the green look at its one height, with the same roles', () => {
    render(<Segmented label="View" value="day" options={VIEWS} onChange={() => {}} size="lg" on="green" panel={(v) => `p-${v}`} />);
    expect(screen.getByRole('tablist').className).toBe('ch-seg ch-well ch-seg--md ch-seg--green');
    expect(screen.getByRole('tab', { name: 'Day' }).getAttribute('aria-selected')).toBe('true');
  });

  it.each(['light', 'dark'] as const)('reads on the green in %s: words 4.5:1, the chosen edge 3:1', (theme) => {
    for (const ground of [tokenHex('ch-green-800', theme), tokenHex('ch-feature-solid', theme)].map(hex)) {
      const track = laid('ch-on-green-rule', ground);
      const chip = hex(tokenHex('ch-action', theme));
      expect(contrast(hex(tokenHex('ch-on-green-label', theme)), track)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(hex(tokenHex('ch-action-ink', theme)), chip)).toBeGreaterThanOrEqual(4.5);
      expect(Math.max(contrast(chip, track), contrast(laid('ch-on-green-3', chip), track))).toBeGreaterThanOrEqual(3);
    }
    expect(css).toMatch(/\.ch-seg\.ch-seg--green \{[^}]*--ch-seg-on-shadow: inset 0 0 0 1px var\(--ch-on-green-3\)/);
  });
});
