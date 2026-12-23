import { describe, expect, it } from 'vitest';
import { teamCsvRow, teamStatsCsv } from '../team-export';
import { filterFor } from '../../../data/stats-filter';
import type { ChTeamStats } from '../../../data/stats-team';

const row = (over: Partial<ChTeamStats['grid'][number]> = {}): ChTeamStats['grid'][number] => ({
  id: 'p1', name: 'Ada Lin', rounds: 10, sgRounds: 7, legs: [0.123, -0.456, null, 1], total: 0.667, change: null, avg: 73.25, ...over,
});

describe('Team Stats export (S9, stats audit 2026-12-02)', () => {
  it('says what each figure is: the window dates, every round, the rounds with strokes gained, the baseline and the estimate rule', () => {
    const f = teamStatsCsv([row()], { teamName: 'Demo University', filter: filterFor('season'), meta: { from: '2026-09-01', to: '2026-11-20', baseline: 'the Tour baseline', estimated: 'exclude' } });
    expect(f.head).toEqual(['Player', 'From', 'To', 'Rounds', 'Scoring avg', 'Rounds with SG', 'SG Off the tee', 'SG Approach', 'SG Around green', 'SG Putting', 'SG total', 'SG change', 'Normal swing', 'Change against', 'Baseline', 'Estimated SG']);
    expect(f.rows[0]).toEqual(['Ada Lin', '2026-09-01', '2026-11-20', 10, 73.3, 7, 0.12, -0.46, null, 1, 0.67, null, null, null, 'the Tour baseline', 'Left out']);
    expect(f.name).toBe('demo-university-stats-season.csv');
  });

  // Stats root cause STAT-C43 (stats-39): the file had no team line and no change, so a coach could not see either in the sheet.
  it('opens with the team’s row, and each change carries its normal swing and what it is against', () => {
    const team = teamCsvRow({
      figures: [{ key: 'score', value: 74.2 }, { key: 'sg', value: -2.1, delta: 0.4, se: 0.3, context: 'vs previous 10' }] as unknown as ChTeamStats['figures'],
      roundCount: 34, sgRounds: 30, legTotals: [-0.5, -1, -0.2, -0.4], team: { sgMean: -2.1, sgHalves: { delta: 9, se: 9 } } as unknown as ChTeamStats['team'],
    });
    const f = teamStatsCsv([row({ change: -0.75, changeSe: 0.51 })], { teamName: 'T', filter: filterFor('season'), team });
    expect(f.rows.map((r) => [r[0], r[3], r[10], r[11], r[12], r[13]])).toEqual([
      ['Team', 34, -2.1, 0.4, 0.6, 'Previous 10'],
      ['Ada Lin', 10, 0.67, -0.75, 1.02, 'Their older rounds'],
    ]);
  });

  it('a row built without the counts leaves those cells empty rather than guessing', () => {
    const f = teamStatsCsv([row({ sgRounds: undefined, avg: null })], { teamName: 'T', filter: filterFor('season') });
    expect(f.rows[0]![4]).toBeNull();
    expect(f.rows[0]![5]).toBeNull();
    expect(f.rows[0]!.slice(-2)).toEqual([null, null]);
  });
});
