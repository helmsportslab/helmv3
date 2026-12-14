import { describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

/**
 * Ask digests (review, 11 Dec 2026): the digest cron reads rounds with the service role, so RLS does not keep a player's rounds for
 * another team out. `teamId` scopes the read to this team's rounds and rounds with no team; the screens leave it out and read as before.
 */

vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));

import { figuresOfWindow } from '../player-figures';
import { loadSeasonRounds } from '../season';

const round = (id: string, team_id: string | null, total_score: number) => ({
  id,
  player_id: 'p1',
  team_id,
  is_test: false,
  status: 'completed',
  round_date: '2026-10-01',
  created_at: `2026-10-01T1${id.length}:00:00.000Z`,
  course_library: null,
  total_score,
  holes_played: 18,
  front_nine: Math.floor(total_score / 2),
  back_nine: Math.ceil(total_score / 2),
  total_putts: 31,
});

function client() {
  const sb = createFakeSupabase({ tables: { golf_rounds: [round('a1', 'team-a', 70), round('b1', 'team-b', 90), round('n1', null, 72)] } });
  return sb as unknown as Parameters<typeof loadSeasonRounds>[0];
}

describe('loadSeasonRounds team scope', () => {
  it("a round on team B does not move team A's figure", async () => {
    const scoped = await loadSeasonRounds(client(), ['p1'], { surface: 'test', since: null, teamId: 'team-a' });
    expect(scoped.error).toBe(false);
    expect(scoped.rounds.map((r) => r.id).sort()).toEqual(['a1', 'n1']);
    expect(figuresOfWindow(scoped.rounds, new Map()).scoring_average).toBe(71);
  });

  it('without a team the read is what the screens have always had (their session scopes it)', async () => {
    const all = await loadSeasonRounds(client(), ['p1'], { surface: 'test', since: null });
    expect(all.rounds.map((r) => r.id).sort()).toEqual(['a1', 'b1', 'n1']);
  });
});
