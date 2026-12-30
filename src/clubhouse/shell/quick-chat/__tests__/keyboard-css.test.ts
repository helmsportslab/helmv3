import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../../../__tests__/_scan';

/**
 * RD-006 I-4 (C-8): the composer and the body's floor follow the keyboard on iOS's own beat, 250 ms on its curve, together;
 * today's 480 ms token stays for its other users. Animations off zeroes the new one beside the old.
 */
const tokens = readFileSync(join(ROOT, 'styles/tokens.css'), 'utf8');
const quick = readFileSync(join(ROOT, 'styles/quick-chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const BEAT = 'var(--ch-dur-keyboard-ios) var(--ch-ease-keyboard)';

describe('the keyboard beat', () => {
  it('is 250 ms on the iOS keyboard curve, and the 480 ms token is left alone', () => {
    expect(tokens).toMatch(/--ch-dur-keyboard-ios: 250ms;/);
    expect(tokens).toMatch(/--ch-ease-keyboard: cubic-bezier\(0\.32, 0\.72, 0, 1\);/);
    expect(tokens).toMatch(/--ch-dur-keyboard: 480ms;/);
  });

  it('is zero under Animations off, beside the old one', () => {
    expect(tokens).toMatch(/--ch-dur-keyboard: 0ms;\s*--ch-dur-keyboard-ios: 0ms;/);
  });

  it('glides the composer by transform and sets the body’s floor at once (no layout transition, css-quality gate)', () => {
    expect(quick).toMatch(new RegExp(`\\.qc__foot \\{[^}]*transition: transform ${BEAT.replace(/[()]/g, '\\$&')};`));
    expect(quick).toMatch(/\.qc__body \{ padding-bottom: calc\(16px \+ var\(--ch-qc-kb, 0px\)\); \}/);
    expect(quick).not.toContain('--ch-dur-keyboard)');
  });

  it('jumps to place under Reduce Motion', () => {
    expect(quick).toMatch(/\.ch-qcs\.is-reduce \.qc__foot \{ transition: none; \}/);
  });

  it('takes the Latest key with the composer it stands on, on the same beat', () => {
    const foot = /\.ch-qcs \.qc__foot \{ flex: none; ([^}]*)\}/.exec(quick)![1]!.trim();
    expect(/\.ch-qcs \[data-ch-jump\] \{ ([^}]*)\}/.exec(quick)![1]!.trim()).toBe(foot);
    expect(quick).toMatch(/\.ch-qcs\.is-reduce \[data-ch-jump\] \{ transition: none; \}/);
  });
});
