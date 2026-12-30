import { describe, expect, it, vi } from 'vitest';
import { pooledRate } from '../figure-window';
import { playerStandardSource, playerScoringRounds, roundsInFilter, type ChRoundCache } from '../stats-common';
import type { ChRound } from '../season';
import { filterFor, type ChFilter } from '../stats-filter';

vi.mock('server-only', () => ({}));

describe('Player scoring inputs', () => {
  it('pools recorded opportunities, ignoring unknowns, totals and rounds with no chances', () => {
    const rows = [[1, 2], [7, 8], [6, 9], [9, 17], [10, 35], [null, 9], [0, 0], [5, 6]];
    const cache = new Map(rows.map(([made, chances], i) => [String(i), { scrambles_converted: made, scramble_attempts: chances } as ChRoundCache]));
    const rounds = rows.map((_, i) => ({ id: String(i), total_only: i === 7 }));
    expect(pooledRate(rounds, cache, 'scrambling')).toEqual({ made: 33, chances: 71, rounds: 5, pct: (33 / 71) * 100 });
    expect(pooledRate(rounds.slice(5), cache, 'scrambling').pct).toBeNull();
  });

  it('separates practice, picks, 9s, totals, season and the newest-ten cut', () => {
    const round = (id: string, round_type: string, holes_played = 18, total_only = false): ChRound => ({
      id, round_type, round_date: '2026-09-01', total_score: 4 * holes_played, holes_played,
      player_id: 'one', course_name: null, tees_played: null, score_to_par: 0, front_nine: null, back_nine: null,
      total_putts: null, total_gir: null, total_gir_possible: null, total_fairways_hit: null, total_fairways: null,
      strokes_gained_total: null, strokes_gained_tee: null, strokes_gained_approach: null,
      strokes_gained_around_green: null, strokes_gained_putting: null, ...(total_only ? { total_only: true } : {}),
    });
    const rows = [round('p', 'practice'), round('nine', 'tournament', 9), round('total', 'tournament', 18, true),
      round('q', 'qualifier'), ...Array.from({ length: 10 }, (_, i) => round(String(i), 'tournament'))];
    const ids = (f: ChFilter) => roundsInFilter(playerScoringRounds(rows, f), f, '2026-08-01').map(r => r.id);
    const f = filterFor();
    expect(ids(f)).toEqual(['total', 'q', '0', '1', '2', '3', '4', '5', '6', '7']);
    expect(ids({ ...f, types: ['practice'] })).toEqual(['p']);
    expect(ids({ ...f, pick: { mode: 'only', ids: ['p', '9'] } })).toEqual(['p', '9']);
    expect(ids({ ...f, pick: { mode: 'skip', ids: ['q'] } })).not.toContain('p');
    expect(ids({ ...f, holes: '9' })).toEqual(['nine']);
    expect(ids(filterFor('qualifiers'))).toEqual(['q']);
    expect(ids(filterFor('season'))).toHaveLength(12);
    const all = ids({ ...f, span: 'all' });
    expect(all).toHaveLength(12);
    expect(all).toContain('p');
    expect(all).not.toContain('total');
  });
});

it('requires the corresponding tour and season before displaying an individual comparison', () => {
  const row = { metric_id: 'gir_pct', pga_tour_value: 66, season: '2025', source_url: 'https://www.pgatour.com/stats/detail/103' };
  expect(playerStandardSource(row, 'pga')).toEqual({ label: 'gir_pct', season: '2025', url: row.source_url });
  expect(playerStandardSource(row, 'lpga')).toBeNull();
  expect(playerStandardSource({ ...row, season: '' }, 'pga')).toBeNull();
  expect(playerStandardSource({ ...row, source_url: 'https://pgatour.com.example.org' }, 'pga')).toBeNull();
});
