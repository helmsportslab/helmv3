import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Overnight polish (2026-10-15): at night --ch-ivory-* and --ch-green-800/900 are surface colours, so ink taken from
 * them went dark on dark wherever the fill or the page under it is dark at night (Roster's Active filter, Messages'
 * selected thread, Round's figures, the Stats tape). Ink on a green fill takes --ch-on-fill-*, forest ink on the page
 * or a pale tint takes --ch-forest-*. These rules keep the palette step on purpose: their fill stays light at night,
 * or the rule is the night's own.
 */
const dir = join(__dirname, '../styles');
const rules = readdirSync(dir)
  .filter((f) => f.endsWith('.css') && f !== 'tokens.css' && f !== 'auth.css')
  .flatMap((f) => [...readFileSync(join(dir, f), 'utf8').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ f, sel: m[1]!.trim().split('\n').pop()!.trim(), body: m[2]! })));
const bgOf = (body: string) => /background(?:-color)?:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? '-';

describe('ink that holds at night', () => {
  it('Home keeps the Up next card dark behind the ivory text in both themes', () => {
    const card = rules.find((r) => r.f === 'home.css' && r.sel === '.ch-h-up' && bgOf(r.body) !== '-');
    expect(bgOf(card?.body ?? '')).toBe('var(--ch-feature-bg)');
  });

  it("Home's next practice block and this week's today chip read at 4.5:1 at night", () => {
    // By day --ch-green-500 is a deep green; at night it is a pale one, 2.1:1 under the ivory ink.
    const src = readFileSync(join(dir, 'tokens.css'), 'utf8');
    const night = src.slice(src.indexOf("html[data-fw-theme='dark'] [data-ui='clubhouse'] {"));
    const hex = (name: string) => new RegExp(`${name}: (#[0-9a-f]{6});`).exec(night.slice(0, night.indexOf('\n}')))?.[1] ?? '';
    const lum = (h: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const home = readFileSync(join(dir, 'home.css'), 'utf8');
    for (const sel of [".ch-h-plan__seg[data-state='next']"]) {
      const at = home.indexOf(`html[data-fw-theme='dark'] ${sel}`);
      expect(at, `${sel} has a night rule`).toBeGreaterThan(-1);
      const fill = /background: var\((--ch-[\w-]+)\);/.exec(home.slice(at, home.indexOf('}', at)))?.[1] ?? '';
      const [ink, under] = [lum(hex('--ch-text-on-accent')), lum(hex(fill))];
      expect((ink + 0.05) / (under + 0.05), sel).toBeGreaterThanOrEqual(4.5);
    }
    // Today is a brass chip (Nick, 1 Jan 2027): one dark ink on one brass, by day and at night, read from the tokens themselves.
    // The chip is the shared chosen state (styles/brass.css), whose inks brass-parts.test reads on every stop of the foil.
    const week = readFileSync(join(dir, '../screens/home/WeekTile.tsx'), 'utf8');
    expect(week).toMatch(/ch-h-wk__date ch-num' \+ \(d\.today \? ' ch-br-chosen' : ''\)/);
    const chip = home.slice(home.indexOf('.ch-h-wk > li.is-today .ch-h-wk__date {'));
    expect(chip.slice(0, chip.indexOf('}'))).not.toMatch(/background|[^-]color/);
    for (const name of ['--ch-brass', '--ch-brass-on']) expect(night, `${name} is one value by day and at night`).not.toMatch(new RegExp(`${name}: `));
    const [ink, brass] = [lum(/--ch-brass-on: (#[0-9a-f]{6});/.exec(src)![1]!), lum(/--ch-brass: (#[0-9a-f]{6});/.exec(src)![1]!)];
    expect((Math.max(ink, brass) + 0.05) / (Math.min(ink, brass) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });

  it('ivory ink sits only where the fill turns light at night, or in a night rule', () => {
    const left = rules.filter((r) => /(?<![-\w])color:\s*(?:color-mix\(in oklab, )?var\(--ch-ivory-(0|25|50|100)\)/.test(r.body)).map((r) => `${r.f} ${r.sel}`);
    expect(left.sort()).toEqual(
      [
        'rounds-track.css .ch-rtcv__n',
        "stats.css html[data-fw-theme='dark'] .ch-st .ch-sgt",
        "ui.css html[data-fw-theme='dark'] .ch-score--double",
      ].sort(),
    );
  });
  it('forest ink never sits on the page or a tint that goes dark at night', () => {
    const flips = /^(-|var\(--ch-green-(25|50|100)\)|var\(--ch-ivory-\d+\)|var\(--ch-bg-surface\)|var\(--ch-ledger-row-hover\)|var\(--ch-sel\))$/;
    const left = rules
      .filter((r) => /(?<![-\w])color:\s*var\(--ch-green-(800|900)\)/.test(r.body) && flips.test(bgOf(r.body)))
      .filter((r) => !r.sel.includes("data-fw-theme='dark'") && !r.sel.includes('.ch-sgt'))
      .map((r) => `${r.f} ${r.sel}`);
    // The phone strip's current hole sits on its own ivory plate (::before, --ch-on-green-ink).
    expect(left.sort()).toEqual(['rounds-track.css .ch-rt-strip .ch-rt-strip__h.is-cur .ch-score', 'rounds-track.css .ch-rt-strip .ch-rt-strip__h.is-cur em'].sort());
  });
  it('the night keeps both ink families light, and the day keeps the palette values', () => {
    const tokens = readFileSync(join(dir, 'tokens.css'), 'utf8');
    expect(tokens).toMatch(/--ch-on-fill-50: #f9f7f1;[\s\S]*--ch-forest-800: #0b3a25;[\s\S]*--ch-forest-900: #082b1c;/);
    const night = tokens.slice(tokens.indexOf("html[data-fw-theme='dark'] [data-ui='clubhouse'] {"));
    expect(night.slice(0, night.indexOf('\n}'))).toMatch(/--ch-on-fill-50: #f3efe6;[\s\S]*--ch-forest-800: #cfe6d7;/);
  });
});
