import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Ask's home sits in a scrolling column with one line pinned under it. Shrunk to that column, its last sentence printed
 * over the line on a phone. jsdom lays nothing out, so this reads the rule that stops it.
 */
const css = ['coachhelm-ask-a.css', 'coachhelm-ask-board.css'].map((f) => readFileSync(join(__dirname, '../styles', f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the foot of Ask’s home', () => {
  it('the home keeps its full height, on a phone and on a desk', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, sel]) => /\.ch-aka-home(\.is-desk)?$/.test(sel!.trim()));
    expect(rules.find(([, sel]) => sel!.trim().endsWith('.ch-aka-home'))![2]).toMatch(/flex:\s*1 0 auto;/);
    for (const [, sel, body] of rules) for (const [flex] of body!.matchAll(/(?<![\w-])flex:[^;]+/g)) expect(flex, sel!.trim()).toBe('flex: 1 0 auto');
  });
});
