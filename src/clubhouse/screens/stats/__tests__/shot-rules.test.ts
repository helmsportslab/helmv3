import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AROUND_GREEN_THRESHOLD_YARDS } from '@/lib/utils/golf-stats-calculator-shots';
import { LEG_RULES } from '../../../lib/stat-definitions';

/** STAT-C34: the line between an approach and a shot around the green is one number, and every caption reads it from its one place. */
describe('which shots each part counts', () => {
  it('the rules name the yardage the figures are worked out with, and no other', () => {
    for (const rule of [LEG_RULES.approach, LEG_RULES.around]) expect(rule.match(/\d+/g)).toEqual([String(AROUND_GREEN_THRESHOLD_YARDS)]);
    for (const rule of [LEG_RULES.tee, LEG_RULES.putting]) expect(rule).not.toMatch(/\d+ yards/);
  });

  it('no Stats screen writes that line’s yards by hand', () => {
    const dir = join(process.cwd(), 'src/clubhouse/screens/stats');
    for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((x) => /\.tsx?$/.test(x) && !x.includes('__tests__'))) {
      const code = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
      expect(code.match(/(shots?|approach(es)?|chips?|pitch(es)?)[^.`'"]{0,40}(over|within|from|of) \d+ yards/gi), f).toBeNull();
    }
  });
});
