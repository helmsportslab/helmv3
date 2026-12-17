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
    expect(tokens).toMatch(/--ch-ease-keyboard: var\(--ch-ease-ios\);/);
    expect(tokens).toMatch(/--ch-dur-keyboard: 480ms;/);
  });

  it('is zero under Animations off, beside the old one', () => {
    expect(tokens).toMatch(/--ch-dur-keyboard: 0ms;\s*--ch-dur-keyboard-ios: 0ms;/);
  });

  it('moves the composer and the body’s floor together, and nothing in the sheet still takes 480 ms', () => {
    expect(quick).toMatch(new RegExp(`\\.qc__foot \\{[^}]*transition: transform ${BEAT.replace(/[()]/g, '\\$&')};`));
    expect(quick).toMatch(new RegExp(`\\.qc__body \\{ padding-bottom: calc\\(16px \\+ var\\(--ch-qc-kb, 0px\\)\\); transition: padding-bottom ${BEAT.replace(/[()]/g, '\\$&')};`));
    expect(quick).not.toContain('--ch-dur-keyboard)');
  });

  it('jumps to place under Reduce Motion', () => {
    expect(quick).toMatch(/\.ch-qcs\.is-reduce \.qc__foot, \.ch-qcs\.is-reduce \.qc__body \{ transition: none; \}/);
  });
});
