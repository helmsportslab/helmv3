import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CH_BUSY, CH_DUR, CH_DUR_MS, CH_EASE_IOS, CH_EASE_OUT, CH_SHEET, CH_SPRING, CH_SWIPE, chSpring } from '../lib/motion';

/**
 * The motion vocabulary: styles/tokens.css and lib/motion.ts say the same thing, so a page animated in CSS and one animated
 * in script move alike. The values are the design's to choose (docs/design/DESIGN_GUIDE.md). What the rest of the tree may
 * still use outside the vocabulary is held by the motion gate (motion-gate.test.ts, 'retired-token').
 */
const tokens = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');
const token = (name: string) => tokens.match(new RegExp(`--ch-${name}:\\s*([^;]+);`))?.[1]?.trim();

describe('the motion vocabulary (3.2)', () => {
  it('the durations, the same in CSS, in seconds and in milliseconds', () => {
    for (const [name, ms] of Object.entries(CH_DUR_MS)) {
      expect(token(`dur-${name}`), name).toBe(`${ms}ms`);
      expect(Math.round(CH_DUR[name as keyof typeof CH_DUR] * 1000), name).toBe(ms);
    }
  });

  it('the curves, the same in CSS and in script', () => {
    expect(token('ease-ios')).toBe(`cubic-bezier(${CH_EASE_IOS.join(', ')})`);
    expect(token('ease-out')).toBe(`cubic-bezier(${CH_EASE_OUT.join(', ')})`);
  });

  it('the loading beats, the same in CSS and in script', () => {
    expect(token('dur-busy-delay')).toBe(`${CH_BUSY.delay}ms`);
    expect(token('dur-busy-min')).toBe(`${CH_BUSY.min}ms`);
  });

  it('a released drag finishes on the sheet spring', () => {
    expect(chSpring('gesture')).toMatchObject({ stiffness: expect.closeTo(CH_SPRING.stiffness, 1), damping: expect.closeTo(CH_SPRING.damping, 1), mass: CH_SPRING.mass });
  });

  it('the swipe and sheet thresholds', () => {
    expect(CH_SWIPE).toEqual({ edge: 20, commitProgress: 0.5, commitVelocity: 0.7 });
    expect(CH_SHEET).toEqual({ commitFraction: 0.25, commitVelocity: 0.4 });
  });
});
