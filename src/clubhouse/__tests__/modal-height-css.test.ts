import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './_scan';

/**
 * RD-009 I-106: a dialog has no set height, so a percentage height limit on its panel has nothing to measure from.
 * Chrome ignores it; Safari's engine reads it as zero, and See votes on a poll opened a dimmed page with no sheet.
 * A panel's limit goes through --ch-modal-max-h (controls.css), in dvh.
 */
const dir = join(ROOT, 'styles');
const files = readdirSync(dir).filter((f) => f.endsWith('.css'));

describe("a dialog's height limit", () => {
  it('is never a percentage of the dialog', () => {
    const bad = files.flatMap((f) =>
      [...readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter((m) => /\.ch-modal__panel(?![\w-])[^\s>+~,]*\s*(,|$)/.test(m[1]!.trim()) && /(?:^|[;\s])(?:max-height|--ch-modal-max-h):\s*[\d.]+%/.test(m[2]!))
        .map((m) => `${f}: ${m[1]!.trim()}`),
    );
    expect(bad).toEqual([]);
  });
  it('is 78dvh for See votes on the phone and 82dvh on the desktop', () => {
    const css = readFileSync(join(dir, 'messages-details.css'), 'utf8');
    expect([...css.matchAll(/\.ch-msd-votes \.ch-modal__panel \{\s*--ch-modal-max-h: (\w+);/g)].map((m) => m[1])).toEqual(['78dvh', '82dvh']);
  });
});
