import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * W12 on the desk zones (motion audit 2026-12-03): ZoneBig rolls only the named hero figures, the SG total, each keyed by its
 * subject (the player, the round) so another subject shows still. Every other zone figure takes its new value at once.
 */
const read = (p: string) => readFileSync(join(process.cwd(), 'src/clubhouse/screens', p), 'utf8');
const rolls = (src: string) => src.split('\n').filter((l) => /<(Big|ZoneBig)\b[^>]*\broll\b/.test(l));

describe('ZoneBig roll sites', () => {
  it('the player’s SG total on the overview, keyed by player', () => {
    const r = rolls(read('stats/OverviewZones.tsx'));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatch(/key=\{data\.id\}/);
    expect(r[0]).toMatch(/formatSigned\(sg\)/);
  });

  it('a round’s SG total on its review, keyed by round', () => {
    const src = read('rounds/RoundReview.tsx');
    expect(src.match(/<DigitRoll\b/g)).toHaveLength(1);
    expect(src).toMatch(/<b key=\{r\.id\}[^>]*>\s*<DigitRoll value=\{formatSigned\(sg\.total\)\}/);
    expect(rolls(src)).toEqual([]);
  });

  it('no other zone figure rolls (counts, percentages, a change, a best)', () => {
    expect(rolls(read('stats/StatsPlayer.tsx'))).toEqual([]);
    expect(rolls(read('stats/RoundsExtra.tsx'))).toEqual([]);
  });
});
