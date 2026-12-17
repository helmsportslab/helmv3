import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** CoachHelm Ask option A, step 11 (docs/clubhouse/coachhelm-ask/MOTION.md): the motion lives in tokens and one existing keyframe. */
const styles = join(__dirname, '../styles');
const ask = readFileSync(join(styles, 'coachhelm-ask-a.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = readFileSync(join(styles, 'tokens.css'), 'utf8');

describe('option A motion', () => {
  it('adds no keyframes of its own: every animation is motion.css’s ch-arrive', () => {
    expect(ask).not.toMatch(/@keyframes/);
    const names = [...ask.matchAll(/(?<![\w-])animation:\s*([a-z-]+)/g)].map((m) => m[1]).filter((n) => n !== 'none');
    expect(names.length).toBeGreaterThanOrEqual(9);
    expect(new Set(names)).toEqual(new Set(['ch-arrive']));
  });

  it('names its three new beats as tokens, and Animations off zeroes them', () => {
    for (const token of ['--ch-ask-dur-land: 560ms', '--ch-ask-dur-panel: 420ms', '--ch-ask-dur-glow: 1600ms']) expect(tokens).toContain(token);
    for (const name of ['land', 'panel', 'glow']) expect(tokens).toContain(`--ch-ask-dur-${name}: 0ms`);
    expect(ask).not.toMatch(/\b\d{3,4}ms\b.*\bch-arrive|ch-arrive\s+\d{3,4}ms/);
  });

  it('animates opacity and transform only: no layout property in a keyframe-driven rule', () => {
    const rules = [...ask.matchAll(/([^{}]+)\{([^}]*animation:[^}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(10);
    for (const [, sel, body] of rules) expect(body, sel!.trim()).not.toMatch(/\b(left|top|width|height|margin)\s*:/);
  });

  it('Reduce Motion: the rules that travel drop the travel, and the fades that remain opt in to the 180 ms fade', () => {
    const block = ask.slice(ask.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toContain('--ch-arrive-t: none');
    expect(block).toContain('--ch-rm-animation: var(--ch-dur-crossfade-rm)');
    expect(block).toContain('.ch-ak-wk .slot.is-landing');
    expect(block).toContain('.ch-ask-ev');
  });
});
