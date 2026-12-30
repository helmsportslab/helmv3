import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The event form's When row and the detail plate's title: what the stylesheet has to say for both to be read whole. */
const css = readFileSync(join(__dirname, '../styles/calendar.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = readFileSync(join(__dirname, '../styles/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Every top-level rule body whose selector list holds this exact selector (rules inside a media query are indented). */
const rules = (selector: string) =>
  [...css.matchAll(/^([^\s@}][^{}]*)\{([^}]*)\}/gm)].filter((m) => m[1]!.split(',').some((s) => s.trim() === selector)).map((m) => m[2]!);

type Rgb = [number, number, number];
const hex = (name: string): Rgb => {
  const v = tokens.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6}|var\\((--[\\w-]+)\\))`, 'i'));
  if (!v) throw new Error(name);
  return v[2] ? hex(v[2]) : ([1, 3, 5].map((i) => parseInt(v[1]!.slice(i, i + 2), 16)) as Rgb);
};
const lum = (c: Rgb) => {
  const [r, g, b] = c.map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: Rgb, b: Rgb) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

describe('Event form, When', () => {
  it('gives the date its own line at every width, with the two times sharing the next', () => {
    expect(rules('.ch-ed__row').join('')).toMatch(/grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    expect(rules('.ch-ed__row > .ch-df--row').join('')).toMatch(/grid-column:\s*1 \/ -1/);
  });

  it('gives the half that holds the times more of the form than the half that holds the people', () => {
    const [first, second] = [...rules('.ch-ed').join('').matchAll(/minmax\(0, ([\d.]+)fr\)/g)].map((m) => Number(m[1]));
    expect(first).toBeGreaterThan(second!);
  });
});

describe('Detail plate title', () => {
  it('takes the plate’s light ink wherever the plate is drawn, a phone sheet included', () => {
    expect(rules('.ch-root .ch-in__plate .ch-in__title').join('')).toMatch(/color:\s*var\(--ch-stage-ink\)/);
  });

  it('light ink reads on the plates and the page’s dark ink does not', () => {
    for (const plate of ['--ch-green-fill-600', '--ch-green-800', '--ch-info-600', '--ch-warning-600', '--ch-ink-700']) {
      expect(ratio(hex('--ch-stage-ink'), hex(plate)), plate).toBeGreaterThan(4.5);
      expect(ratio(hex('--ch-ink-900'), hex(plate)), plate).toBeLessThan(4.5);
    }
  });
});
