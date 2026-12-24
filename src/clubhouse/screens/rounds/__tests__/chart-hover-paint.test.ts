import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The charts on Rounds fade and move under the pointer; an animated filter repaints on every frame (ALL-C21). */
describe('rounds.css', () => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/rounds.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('animates no filter', () => {
    const transitions = [...css.matchAll(/transition(?:-property)?:([^;]+);/g)].map((m) => m[1]!.trim());
    expect(transitions.length).toBeGreaterThan(20);
    expect(transitions.filter((t) => /(^|[\s,])filter\b/.test(t))).toEqual([]);
  });
});
