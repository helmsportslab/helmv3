import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Phone sign in, sheet up for the keyboard (2026-10-14, Playwright WebKit on the preview): the strip of course left
 * above the sheet is pine, and the wordmark kept its daylight inks (near-black "Golf", green "Helm") on it; the line
 * over the course rode up with the closing window and crossed the wordmark while it faded.
 */
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/auth.css'), 'utf8');

function rule(selector: string): string {
  const start = css.lastIndexOf(`${selector} {`);
  expect(start, `${selector} rule`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

// The glass is named in auth-tokens.css; the page reads the names, and the names hold these values.
const tokens = readFileSync(join(process.cwd(), 'src/clubhouse/styles/auth-tokens.css'), 'utf8');

describe('sign in: the wordmark over the course with the sheet up', () => {
  it('is on glass of its own, as setup’s is, so the pine behind it never reaches its inks (1 Jan 2027)', () => {
    const phone = css.slice(css.indexOf('/* On its own glass, as setup'));
    expect(phone.slice(0, phone.indexOf('}'))).toMatch(/background:\s*var\(--ch-au-mark-glass\)/);
    expect(tokens).toMatch(/--ch-au-mark-glass:\s*rgb\(251 250 246 \/ 0\.88\)/);
    expect(tokens).toMatch(/--ch-au-mark-ink:\s*#1c1b18/);
    expect(rule("  .ch-au .ch-au-photo .ch-au-mark span")).toMatch(/color:\s*(#1c1b18|var\(--ch-au-mark-ink\)|var\(--ch-text-primary\))/);
    // The dark theme's glass is dark, with that theme's inks.
    expect(rule("html[data-fw-theme='dark'] .ch-au .ch-au-mark")).toMatch(/background:\s*var\(--ch-au-mark-glass-dark\)/);
    expect(tokens).toMatch(/--ch-au-mark-glass-dark:\s*rgb\(28 33 29 \/ 0\.88\)/);
    expect(rule("html[data-fw-theme='dark'] .ch-au .ch-au-photo .ch-au-mark span")).toMatch(/color:\s*var\(--ch-text-primary\)/);
  });

  it('is clear of the line over the course, which leaves early in the rise', () => {
    expect(rule(".ch-au[data-kb='up'] .ch-au-say")).toMatch(/transition-duration:\s*calc\(var\(--ch-au-t-kb\)\s*\/\s*3\)/);
  });
});
