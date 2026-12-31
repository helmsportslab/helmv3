/** Manage selections, as the loader gives it: the board's own place, and the reason a level player was given a place. */
import { beforeEach, expect, it, vi } from 'vitest';

const ws = vi.hoisted(() => ({ now: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const answer = { data: table === 'golf_qualifiers' ? { id: 'q1', team_id: 't1', course_name: null } : [], error: null };
      const q: unknown = new Proxy(() => q, {
        get: (_t, key) => (key === 'then' ? (ok: (v: unknown) => unknown) => Promise.resolve(answer).then(ok) : () => q),
      });
      return q;
    },
  }),
}));
vi.mock('@/lib/coachhelm/v3/qualifying/loader', async (real) => ({ ...(await real<object>()), loadQualifyingWorkspace: async () => ws.now }));

import { loadQualifierSelection } from '../qualifiers';

const player = (id: string, rank: number, more: object) => ({
  player_id: id, player_first_name: id, player_last_name: 'Doe', leaderboard_rank: rank, leaderboard_position: rank, leaderboard_tied: false,
  total_to_par: rank, total_score: 72 + rank, rounds_completed: 1, is_top_score_slot: rank === 1, tied_at_cut: false, selection: null, rounds_by_slot: [], ...more,
});
const kept = { selection_type: 'top_score', coach_reasoning: 'Won the last hole' };
function workspace(state: string, candidates: unknown[]) {
  return { qualifier_id: 'q1', name: 'Fall', status: state === 'selected' ? 'completed' : 'in_progress', selection_state: state, selection_slots_total: 1, selection_slots_coach_pick: 0, num_rounds: 1, candidates, tie_at_cut: null };
}
async function people() {
  const got = await loadQualifierSelection({ teamId: 't1', qualifierId: 'q1' });
  if (got.kind !== 'ok') throw new Error(got.kind);
  return got.data.candidates;
}
beforeEach(() => void (ws.now = null));

it('level players carry the place they share, as the board says it', async () => {
  ws.now = workspace('selecting', [
    player('ann', 1, { leaderboard_tied: true, leaderboard_position: 1, tied_at_cut: true, selection: kept }),
    player('bea', 2, { leaderboard_tied: true, leaderboard_position: 1, tied_at_cut: true }),
    player('cal', 3, {}),
  ]);
  expect((await people()).map((c) => c.place)).toEqual(['T1', 'T1', '3']);
  expect((await people())[0]!.tieReason).toBe('Won the last hole');
});

it('a confirmed squad keeps the reason after a later round parts the two players', async () => {
  ws.now = workspace('selected', [player('ann', 1, { selection: kept }), player('bea', 2, {})]);
  expect((await people())[0]!.tieReason).toBe('Won the last hole');
});
