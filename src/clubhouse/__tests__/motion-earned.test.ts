import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { CH_DUR_MS } from '../lib/motion';

/**
 * The shared earned-change pieces in styles/motion.css (motion audit 2026-12-03, W2, W6; `.claude/rules/clubhouse.md`,
 * "Earned change" and the third exception): the live pulse stops by itself, and the completion tick's keyframes are kept.
 */
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/motion.css'), 'utf8');
const root = postcss.parse(css);

function keyframes(name: string): postcss.AtRule | undefined {
  let found: postcss.AtRule | undefined;
  root.walkAtRules(/keyframes$/i, (at) => {
    if (at.params === name) found = at;
  });
  return found;
}

/** Literal durations, loops and paint keyframes in a stylesheet (the motion gate's rules, read here for motion.css alone). */
function counts(text: string) {
  const out = { literal: 0, infinite: 0, paint: 0 };
  postcss.parse(text).walkDecls((d) => {
    let inKeyframes = false;
    for (let p: postcss.Node | undefined = d.parent; p; p = p.parent) if (p.type === 'atrule' && /keyframes$/i.test((p as postcss.AtRule).name)) inKeyframes = true;
    if (inKeyframes && !/^(?:transform|translate|scale|rotate|opacity|stroke-dashoffset|stroke-dasharray|visibility)$/.test(d.prop)) out.paint += 1;
    if (/^(?:transition|animation)(?:-duration|-delay)?$/.test(d.prop)) {
      const bare = d.value.replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, 'V');
      out.literal += [...bare.matchAll(/(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g)].filter((m) => parseFloat(m[1]!) !== 0).length;
    }
    if (/^animation(?:-iteration-count)?$/.test(d.prop) && /\binfinite\b/.test(d.value)) out.infinite += 1;
  });
  return out;
}

function decl(selector: string, prop: string): string | undefined {
  let value: string | undefined;
  root.walkRules((rule) => {
    if (rule.selector !== selector) return;
    rule.walkDecls(prop, (d) => {
      value = d.value;
    });
  });
  return value;
}

describe('the live pulse (.ch-pulse)', () => {
  it('peaks at the press beat out of press plus release (110 up, 280 down), on transform only', () => {
    const frames = keyframes('ch-pulse');
    expect(frames).toBeDefined();
    const steps: string[] = [];
    frames!.walkRules((r) => {
      steps.push(r.selector);
      r.walkDecls((d) => expect(d.prop).toBe('transform'));
    });
    expect(steps).toEqual([`${Math.round((CH_DUR_MS.press / (CH_DUR_MS.press + CH_DUR_MS.release)) * 100)}%`]);
  });

  it('runs 2 to 3 times on the tokens, on the iOS curve, and never loops', () => {
    const animation = decl('.ch-pulse', 'animation');
    expect(animation).toBe('ch-pulse calc(var(--ch-dur-press) + var(--ch-dur-release)) var(--ch-ease-ios) 3');
    expect(decl('.ch-pulse--twice', 'animation-iteration-count')).toBe('2');
    expect(counts(css).infinite).toBe(0);
    expect(counts(css).literal).toBe(0);
  });

  it('only when motion is allowed: nothing under Reduce Motion', () => {
    let media = '';
    root.walkRules('.ch-pulse', (rule) => {
      media = rule.parent?.type === 'atrule' ? (rule.parent as postcss.AtRule).params : '';
    });
    expect(media).toBe('(prefers-reduced-motion: no-preference)');
  });
});

describe('the completion tick', () => {
  it('keeps ch-check-window and ch-check-ink, transform only', () => {
    for (const name of ['ch-check-window', 'ch-check-ink']) {
      const frames = keyframes(name);
      expect(frames, name).toBeDefined();
      frames!.walkDecls((d) => expect(d.prop).toBe('transform'));
    }
  });
});

describe('motion.css stays on the compositor and the tokens', () => {
  it('no paint keyframe, no literal duration, no infinite loop (the working beat loops where its users set it)', () => {
    // One exception, the owner's pick (RD-010, 23 Dec 2026): Ask's thinking words move a background position.
    const shimmer = /@keyframes ch-ask-shimmer \{\s*from \{\s*background-position: 100% 0;\s*\}\s*to \{\s*background-position: 0 0;\s*\}\s*\}/;
    expect(css).toMatch(shimmer);
    expect(counts(css.replace(shimmer, ''))).toEqual({ literal: 0, infinite: 0, paint: 0 });
  });
});
