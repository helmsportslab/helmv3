import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ROOT } from './_scan';

const css = readFileSync(join(ROOT, 'styles', 'practice-scores.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const body = (sel: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.trim() === sel).map((m) => m[2]!).join('\n');

it('practice-91: Your scores on its own card keeps its words and buttons 16px in from the edge, once', () => {
  expect(body('.ch-prc-score.is-player')).toContain('padding: var(--ch-space-3) var(--ch-space-4)');
  // The privacy line pads itself when it stands alone; in this card the card does.
  expect(body('.ch-prc-score.is-player.art > .ch-prc-score__note')).toContain('padding: 0');
});
