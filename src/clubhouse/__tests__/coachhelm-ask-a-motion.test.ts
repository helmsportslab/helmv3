import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** CoachHelm Ask option A, step 11 (docs/clubhouse/coachhelm-ask/MOTION.md): the motion lives in tokens and one existing keyframe. */
const styles = join(__dirname, '../styles');
const ask = readFileSync(join(styles, 'coachhelm-ask-a.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = readFileSync(join(styles, 'tokens.css'), 'utf8');

describe('option A motion', () => {
  // RD-010 (Nick's pick, 23 Dec 2026) adds one thing to "everything is ch-arrive": the thinking words shimmer.
  it('adds no keyframes of its own: every animation is motion.css’s ch-arrive, plus the thinking words’ one shimmer', () => {
    expect(ask).not.toMatch(/@keyframes/);
    const names = [...ask.matchAll(/(?<![\w-])animation:\s*([a-z-]+)/g)].map((m) => m[1]).filter((n) => n !== 'none');
    expect(names.length).toBeGreaterThanOrEqual(9);
    expect(new Set(names)).toEqual(new Set(['ch-arrive', 'ch-ask-shimmer']));
    expect([...ask.matchAll(/ch-ask-shimmer/g)]).toHaveLength(1);
    expect([...ask.matchAll(/\binfinite\b/g)]).toHaveLength(1);
  });

  it('the shimmer is transform only, on a token, and is gone under Reduce Motion, Animations off and forced colours', () => {
    const motion = readFileSync(join(styles, 'motion.css'), 'utf8');
    expect(motion).toMatch(/@keyframes ch-ask-shimmer \{\s*from \{\s*transform: translateX\(-100%\);\s*\}\s*to \{\s*transform: translateX\(100%\);\s*\}\s*\}/);
    // The words run the same beat backwards, so only the window of light moves.
    expect(ask).toMatch(/\.ch-aka-shim__in \{\s*animation-direction: reverse;\s*\}/);
    expect(tokens).toContain('--ch-ask-dur-shimmer: 1.8s');
    expect(tokens).toContain('--ch-ask-dur-shimmer: 0s');
    const gone = [...ask.matchAll(/([^{}]*\.ch-aka-shim)\s*\{\s*display: none;\s*\}/g)].map((m) => m[1]!);
    expect(gone.some((s) => s.includes("[data-motion='off']"))).toBe(true);
    for (const query of ['prefers-reduced-motion: reduce', 'forced-colors: active']) {
      const block = ask.slice(ask.lastIndexOf(`@media (${query})`));
      expect(block, query).toMatch(/\.ch-aka-shim \{\s*display: none;/);
    }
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
    expect(block).toContain('--ch-rm-animation: var(--ch-dur-quick)');
    expect(block).toContain('.ch-ak-wk .slot.is-landing');
    expect(block).toContain('.ch-ask-ev');
  });
});
