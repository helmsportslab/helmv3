import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../Button';

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));

const read = (name: string) => readFileSync(join(process.cwd(), 'src/clubhouse/styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ui = read('ui.css');
const tokens = read('tokens.css');
/** The body of the first rule whose selector is exactly `selector`. */
const rule = (sheet: string, selector: string) => {
  const at = sheet.indexOf(`${selector} {`);
  if (at < 0) return '';
  return sheet.slice(at, sheet.indexOf('}', at));
};

afterEach(cleanup);

/** The press well (owner, 16 Dec 2026: "the button being indented with touch and bouncing back up"). */
describe('press well', () => {
  it('a filled key carries the well; a ghost key, with no face to push, does not', () => {
    for (const variant of ['primary', 'secondary', 'ink', 'danger'] as const) {
      const { container } = render(<Button variant={variant}>Save</Button>);
      const well = container.querySelector('.ch-btn > .ch-press-well');
      expect(well, variant).not.toBeNull();
      expect(well?.getAttribute('aria-hidden')).toBe('true');
      cleanup();
    }
    const { container } = render(<Button variant="ghost">Skip</Button>);
    expect(container.querySelector('.ch-press-well')).toBeNull();
  });

  it('fades in over the press beat on ease-out and out over release on the iOS curve, by opacity alone', () => {
    const rest = rule(ui, '.ch-press-well');
    expect(rest).toContain('opacity: 0');
    expect(rest).toContain('pointer-events: none');
    expect(rest).toContain('inset: 0');
    expect(rest).toContain('transition: opacity var(--ch-dur-release) var(--ch-ease-ios)');
    const pressed = rule(ui, ":root:not([data-ch-scrolling]) [data-ch-pressed]:not(:disabled, [aria-disabled='true']) > .ch-press-well");
    expect(pressed).toContain('opacity: 1');
    expect(pressed).toContain('transition: opacity var(--ch-dur-press) var(--ch-ease-out)');
    // Never an animated box-shadow (motion audit F6): nothing transitions the well's shade itself.
    expect(ui).not.toMatch(/\.ch-press-well[^{]*\{[^}]*transition:[^;]*box-shadow/);
  });

  it('answers only the press mark, never :active, so it waits out the finger delay and a scroll never lights it', () => {
    const selectors = [...ui.matchAll(/([^{}]*\.ch-press-well[^{}]*)\{/g)].map((m) => m[1]!.trim());
    expect(selectors.length).toBeGreaterThan(0);
    for (const s of selectors) expect(s, s).not.toContain(':active');
    expect(selectors.some((s) => s.startsWith(':root:not([data-ch-scrolling])') && s.includes('[data-ch-pressed]'))).toBe(true);
  });

  it('a key with the well keeps only its ring while pressed, in both themes', () => {
    const dark = tokens.slice(tokens.indexOf("html[data-fw-theme='dark'] [data-ui='clubhouse'] {"));
    for (const block of [tokens.slice(0, tokens.indexOf("html[data-fw-theme='dark'] [data-ui='clubhouse'] {")), dark]) {
      for (const name of ['--ch-primary-shadow-sunk', '--ch-btn-secondary-shadow-sunk', '--ch-press-sink', '--ch-press-sink-deep', '--ch-danger-shadow-sunk']) {
        expect(block, name).toMatch(new RegExp(`${name}:`));
      }
      expect(/--ch-primary-shadow-sunk:\s*([^;]+);/.exec(block)?.[1]).not.toContain('inset');
      expect(/--ch-btn-secondary-shadow-sunk:\s*([^;]+);/.exec(block)?.[1]).not.toContain('inset');
    }
    // The well's shades are their own tokens: `--ch-press-well` is the press wash colour that controls, shell and
    // tournaments paint as a background, and a shadow under that name would blank them.
    expect(tokens.match(/--ch-press-well:/g)?.length).toBe(1);
    expect(/--ch-press-well:\s*([^;]+);/.exec(tokens)?.[1]).not.toContain('inset');
    expect(ui).toContain('.ch-btn--primary:has(> .ch-press-well)[data-ch-pressed]');
    expect(ui).toContain('.ch-btn--secondary:has(> .ch-press-well)[data-ch-pressed]');
  });
});
