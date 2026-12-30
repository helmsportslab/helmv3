import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { CH_DUR_MS } from '../../../../lib/motion';
import { POSTED_INK_DELAY_MS } from '../../entry/RoundRuntime';

/**
 * W2 (motion audit 2026-12-03; `.claude/rules/clubhouse.md`, the completion tick): Round posted's ring fades in over the
 * quick beat, then its check draws (window in, ink counter-sliding) over the marks beat on the iOS curve, 80 ms after the
 * ring, with the success haptic (RoundRuntime waits POSTED_INK_DELAY_MS). Reduce Motion shows the end state.
 */
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/rounds-track.css'), 'utf8');

function animations(): Map<string, { value: string; reduceGuard: boolean }> {
  const out = new Map<string, { value: string; reduceGuard: boolean }>();
  postcss.parse(css).walkDecls('animation', (d) => {
    const rule = d.parent as postcss.Rule;
    const media = rule.parent?.type === 'atrule' ? (rule.parent as postcss.AtRule).params : '';
    out.set(rule.selector, { value: d.value, reduceGuard: /prefers-reduced-motion:\s*no-preference/.test(media) });
  });
  return out;
}

describe('W2: Round posted draws its check', () => {
  it('the haptic waits the marks beat less the release beat: 60 ms', () => {
    expect(POSTED_INK_DELAY_MS).toBe(CH_DUR_MS.marks - CH_DUR_MS.release);
    expect(POSTED_INK_DELAY_MS).toBe(60);
  });

  it('ring on the quick beat; window and ink on the marks beat, iOS curve, the same 80 ms in; none under Reduce Motion', () => {
    const a = animations();
    // MO-1: the spinner's arc closes into the ring (scale and opacity) over the quick beat on the iOS curve.
    expect(a.get('.ch-rt-subm__ok[data-draw]')).toEqual({ value: 'ch-arrive var(--ch-dur-quick) var(--ch-ease-ios) both', reduceGuard: true });
    expect(css).toMatch(/\.ch-rt-subm__ok\[data-draw\] \{\s*--ch-arrive-t: scale\(0\.84\);/);
    const delay = 'calc(var(--ch-dur-marks) - var(--ch-dur-release))';
    expect(a.get('.ch-rt-subm__ok[data-draw] .ch-rt-subm__tick')).toEqual({ value: `ch-check-window var(--ch-dur-marks) var(--ch-ease-ios) ${delay} both`, reduceGuard: true });
    expect(a.get('.ch-rt-subm__ok[data-draw] .ch-rt-subm__ink')).toEqual({ value: `ch-check-ink var(--ch-dur-marks) var(--ch-ease-ios) ${delay} both`, reduceGuard: true });
  });
});
