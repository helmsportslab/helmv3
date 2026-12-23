import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CH_EASE_IOS, chBezier } from '../../../lib/motion';

/**
 * W9 (motion audit 2026-12-03, Lane 3): a range change on the scoring chart runs on the shared motion tokens (the chart's own
 * `1 - (1 - t)^3.2` is retired; since 2026-12-23 the old and new drawings cross in the stylesheet, so the chart has no frame loop of
 * its own), the scrub readout stays plain tabular text that never rolls, and the scrub haptic stays.
 */
const src = readFileSync(join(process.cwd(), 'src/clubhouse/screens/stats/ScoringFeatureChart.tsx'), 'utf8');

describe('W9: the scoring chart’s range change', () => {
  it('eases on the shared tokens, not a private power curve or a frame loop', () => {
    const code = src.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
    expect(code).not.toMatch(/\*\*\s*3\.2|Math\.pow\([^)]*3\.2/);
    expect(code).not.toContain('requestAnimationFrame');
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/stats-redesign.css'), 'utf8');
    for (const cls of ['ch-shs-swap-in', 'ch-shs-swap-out']) expect(css).toMatch(new RegExp(`\\.${cls} \\{[^}]*var\\(--ch-dur-base\\) var\\(--ch-ease-out\\)`));
    const ease = chBezier(CH_EASE_IOS);
    expect(ease(0)).toBeCloseTo(0);
    expect(ease(1)).toBeCloseTo(1);
    // Decelerating: well past halfway at the midpoint, and never past the end.
    expect(ease(0.5)).toBeGreaterThan(0.7);
    for (let t = 0; t <= 1; t += 0.05) expect(ease(t)).toBeLessThanOrEqual(1.0001);
  });

  it('keeps the readout plain (no digit roll) and the scrub haptic', () => {
    expect(src).not.toMatch(/DigitRoll/);
    expect(src).toMatch(/hapticScrub\('step'\)/);
  });
});
