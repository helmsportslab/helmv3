import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tokenHex } from './_tokens';

/** The switch at night (30 Dec 2026): both tracks and the thumb hold 3:1 on a card and on a raised sheet. */
type RGB = number[];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (c: RGB) => c.map((v) => v / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i]!, 0);
const ratio = (a: RGB, b: RGB) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

describe('the switch at night', () => {
  const night = (name: string) => hex(tokenHex(name, 'dark'));
  const tokens = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');
  // The off track's edge: ivory over the track itself.
  const edge = [...tokens.matchAll(/--ch-switch-track-shadow: inset 0 0 0 1px rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/g)].at(-1)!;
  const track = night('ch-switch-track-bg');
  const ring = [1, 2, 3].map((i) => Number(edge[i]) * Number(edge[4]) + track[i - 1]! * (1 - Number(edge[4])));

  it.each(['ch-bg-surface', 'ch-bg-elevated'])('reads on --%s, on and off', (ground) => {
    expect(ratio(night('ch-switch-on-bg'), night(ground))).toBeGreaterThanOrEqual(3);
    expect(ratio(ring, night(ground))).toBeGreaterThanOrEqual(3);
  });

  it('keeps its thumb apart from the on track', () => {
    expect(ratio(night('ch-switch-thumb-bg'), night('ch-switch-on-bg'))).toBeGreaterThanOrEqual(3);
  });
});
