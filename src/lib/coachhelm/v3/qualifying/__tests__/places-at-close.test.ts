/** Whose place on score changes the moment selection closes, worked out before the coach confirms the step (QUAL-C7). */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerException: vi.fn(), logServerEvent: vi.fn() }));

import { placesAtClose } from '../loader';
import type { SelectionCandidate } from '../types';

const cand = (id: string, rounds: Array<[total: number, toPar: number]>, o: Partial<SelectionCandidate> = {}): SelectionCandidate => ({
  player_id: id,
  player_first_name: id,
  player_last_name: 'Player',
  rounds_completed: rounds.length,
  total_score: rounds.reduce((n, [t]) => n + t, 0),
  total_to_par: rounds.reduce((n, [, p]) => n + p, 0),
  leaderboard_rank: null,
  selection: null,
  is_top_score_slot: false,
  rounds_by_slot: rounds.map(([t]) => t),
  ...o,
});
// During play the best pace leads: Bea's one round at 2 under holds a place on score, with Ana's.
const field = () => [
  cand('bea', [[70, -2]], { leaderboard_rank: 1, is_top_score_slot: true }),
  cand('ana', [[74, 2], [74, 2]], { leaderboard_rank: 2, is_top_score_slot: true }),
  cand('cy', [[75, 3], [75, 3]], { leaderboard_rank: 3 }),
  cand('dee', [[77, 5], [76, 4]], { leaderboard_rank: 4 }),
];
const none = new Set<string>();

describe('placesAtClose', () => {
  it('a card a round short loses its place to the next full card', () => {
    expect(placesAtClose(field(), { tieRule: 'coach', top_n: 2, exempt: none })).toEqual({ gain: ['cy'], lose: ['bea'], tie: [] });
  });

  it('nothing changes when every card on score is complete', () => {
    const full = field().map((c) => (c.player_id === 'bea' ? cand('bea', [[70, -2], [71, -1]], { is_top_score_slot: true }) : c));
    expect(placesAtClose(full, { tieRule: 'coach', top_n: 2, exempt: none })).toEqual({ gain: [], lose: [], tie: [] });
  });

  it('a place that becomes level at the cut is the coach’s to give', () => {
    const level = [...field().filter((c) => c.player_id !== 'dee'), cand('dee', [[75, 3], [75, 3]])].map((c) =>
      c.player_id === 'cy' ? { ...c, is_top_score_slot: true } : c.player_id === 'ana' ? { ...c, is_top_score_slot: true } : { ...c, is_top_score_slot: false },
    );
    expect(placesAtClose(level, { tieRule: 'coach', top_n: 2, exempt: none })).toEqual({ gain: [], lose: [], tie: ['cy'] });
  });

  it('an exempt player on score moves to a pick: not a place lost, and the next player moves up', () => {
    expect(placesAtClose(field(), { tieRule: 'coach', top_n: 2, exempt: new Set(['ana']) })).toEqual({ gain: ['cy', 'dee'], lose: ['bea'], tie: [] });
  });
});
