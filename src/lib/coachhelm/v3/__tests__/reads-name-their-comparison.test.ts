import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));

import { ParTypeGenerator } from '@/lib/coachhelm/v3/generators/par-type';
import { PuttDistanceGenerator } from '@/lib/coachhelm/v3/generators/putt-distance';

const firstLine = (s: string) => s.split(/\.\s/)[0] ?? '';

const parRead = (over: Record<string, unknown> = {}) =>
  new ParTypeGenerator('p1', 4).composeContent({
    sampleN: 12, playerValue: 4.5, par: 4, cohort_gender: 'mens', rounds_played: 12, birdie_rate: 6, par_rate: 50, bogey_rate: 36,
    double_plus_rate: 8, holes_scored: 120, holes_per_round: 10, spanDays: 60, last_round_date: '2026-12-01', ...over,
  } as never);

const puttRead = (bucket: '3_5ft' | '5_10ft' | '10_15ft', playerValue: number) =>
  new PuttDistanceGenerator('p1', bucket).composeContent({
    sampleN: 40, bucket, rawValue: playerValue, playerValue, rounds_played: 15, cohort_gender: 'mens', attempts: 40, spanDays: 60,
    last_round_date: '2026-12-01',
  } as never);

describe('a read says what it is compared with in its first line (CH-C59)', () => {
  it('scoring by par leads with the Tour average and is compared with it, not with par', () => {
    const read = parRead();
    expect(firstLine(read.content)).toContain('the PGA Tour averages');
    expect(read.evidence.comparison_source).toBe('pga_baseline');
    expect(read.evidence.comparison_value).not.toBe(4);
    expect(read.evidence.comparison_label).toBe('PGA Tour par 4 avg');
    expect(firstLine(parRead({ cohort_gender: 'womens' }).content)).toContain('the LPGA Tour averages');
  });

  it('a putting range names the Tour beside the player', () => {
    expect(firstLine(puttRead('3_5ft', 60).content)).toMatch(/60%.*PGA Tour players make 88%/);
  });

  it('no writer compares a player with college', () => {
    const files = globSync('src/lib/coachhelm/v3/{generators,composite}/**/*.ts').filter((f) => !f.includes('__tests__'));
    expect(files.length).toBeGreaterThan(15);
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/comparison_source: '[a-z0-9_]*(college|d1|cohort)/);
  });
});

describe('a read claims only what its own numbers show (CH-C60)', () => {
  it('no range calls itself the biggest, so a player never has two', () => {
    for (const b of ['3_5ft', '5_10ft', '10_15ft'] as const) expect(puttRead(b, 5).content).not.toMatch(/highest-leverage|biggest/i);
  });

  it('the gap is the difference of the two numbers the sentence prints', () => {
    for (const you of [60.4, 60.5, 60.6, 70.49, 87]) {
      const said = puttRead('3_5ft', you).content;
      const mine = Number(/makes? (\d+)%/.exec(said)?.[1]);
      const tour = Number(/players make (\d+)%/.exec(said)?.[1]);
      const gap = Number(/(\d+) points? below Tour/.exec(said)?.[1]);
      expect(gap).toBe(tour - mine);
    }
    expect(puttRead('3_5ft', 87).content).toContain('1 point below Tour');
  });

  it('says the doubles come first only when they cost more than the bogeys', () => {
    expect(parRead({ bogey_rate: 36, double_plus_rate: 8 }).content).not.toContain('Cutting the doubles');
    expect(parRead({ bogey_rate: 20, double_plus_rate: 15 }).content).toContain('Cutting the doubles is the fastest stroke back');
  });

  it('prices a penalty per penalty, never per round', () => {
    const src = readFileSync('src/lib/coachhelm/v3/generators/course-mgmt.ts', 'utf8');
    expect(src).not.toMatch(/strokes per round\.` \+\n\s+staleDataSuffix/);
    expect(src).toContain('Each penalty costs about 1.5 strokes.');
  });
});
