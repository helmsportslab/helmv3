import { beforeEach, describe, expect, it, vi } from 'vitest';

/** PRAC-C17: results go by the day they were played, and by when they were entered only where the database can't say. Synthetic ids only. */
let dates: { data: unknown; error: { code?: string; message: string } | null };
const rows = [
  { id: 'edited', plan_id: 'oct', block_id: 'b', drill_id: 'd1', player_id: 'p1', format: 'makes', value: 4, attempts: 10, entered_at: '2026-11-20T21:00:00Z' },
  { id: 'week', plan_id: 'nov', block_id: 'b', drill_id: 'd1', player_id: 'p1', format: 'makes', value: 6, attempts: 10, entered_at: '2026-11-13T21:00:00Z' },
];
const rpc = vi.fn((fn: string) =>
  Promise.resolve(fn === 'golf_practice_drill_result_dates' ? dates : { data: [{ team_id: 't', block_id: 'b', drill_id: 'd1', name: 'Six-footers', score_format: { type: 'makes', attempts: 10 }, scoring: [] }], error: null }),
);
function from(table: string) {
  const answer = table === 'golf_team_drills' ? { data: { score_format: null }, error: null } : { data: rows, error: null };
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'order']) chain[m] = () => chain;
  chain.limit = () => Promise.resolve(answer);
  chain.maybeSingle = () => Promise.resolve(answer);
  return chain;
}
const log = vi.fn();
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc }) }));
vi.mock('@/lib/golf/player-profiles', () => ({ readGolfPlayerProfiles: async () => ({ data: [{ id: 'p1', first_name: 'Test', last_name: 'Player' }], error: null }) }));
vi.mock('../../lib/track-server', () => ({ chLogServer: (...a: unknown[]) => log(...a) }));
vi.mock('../season', () => ({ loadTeamZone: async () => 'America/New_York' }));

import { loadDrillScoring, loadPlanScores, type ChDrillScoring, type ChPlanScores } from '../practice-scores';

beforeEach(() => {
  log.mockReset();
  dates = { data: [{ plan_id: 'oct', practice_at: '2026-10-01T19:00:00Z' }, { plan_id: 'nov', practice_at: '2026-11-13T20:00:00Z' }], error: null };
});

describe('a result’s practice date', () => {
  it('a drill page lists by practice, and says the practice’s day, not the day it was edited', async () => {
    const got = (await loadDrillScoring('t', 'd1')) as ChDrillScoring | null;
    expect(got?.results.map((r) => [r.id, r.when])).toEqual([['week', 'Nov 13'], ['edited', 'Oct 1']]);
  });
  it('a player’s results carry it', async () => {
    const got = (await loadPlanScores('today', { role: 'player', playerId: 'p1' })) as ChPlanScores | null;
    expect(got?.results.map((r) => r.practiceAt)).toEqual(['2026-10-01T19:00:00Z', '2026-11-13T20:00:00Z']);
  });
  it('a database without the dates yet still shows the scores, by when they were entered, and logs nothing', async () => {
    dates = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    const got = (await loadDrillScoring('t', 'd1')) as ChDrillScoring | null;
    expect(got?.results.map((r) => r.id)).toEqual(['edited', 'week']);
    expect(log).not.toHaveBeenCalled();
  });
});
