/**
 * The database deliberately refuses to remove a player whose unfinished
 * round would otherwise disappear from Continue Round.  That refusal is a
 * safety outcome, not an opaque server failure: the coach needs the exact
 * next step.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

let fake: FakeSupabase;

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => fake),
}));

vi.mock('@/lib/golf/resolve-team-server', () => ({
  resolveCoachTeamIdWithCookie: vi.fn(async () => 'team-1'),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
  logServerEvent: vi.fn(async () => {}),
}));

import { removePlayerFromTeam } from '../roster';
import { updatePlayerStatus } from '../team-management';
import { friendlyReason } from '@/clubhouse/lib/friendly-reason';
import { logServerError } from '@/lib/server-error-logger';

beforeEach(() => {
  vi.clearAllMocks();
  fake = createFakeSupabase({
    user: { id: 'coach-user' },
    tables: {
      golf_coaches: [{ id: 'coach-1', user_id: 'coach-user', organization_id: 'org-1' }],
      golf_team_members: [{ id: 'membership-1', team_id: 'team-1', player_id: 'player-1' }],
      golf_players: [{ id: 'player-1', first_name: 'Player', last_name: 'One' }],
      golf_teams: [{ id: 'team-1', name: 'Team One' }],
    },
  });
});

describe('removePlayerFromTeam — active-round safety guard', () => {
  it('explains that an unfinished round must be completed or explicitly discarded', async () => {
    const originalFrom = fake.from.bind(fake);
    (fake as unknown as { from: (table: string) => ReturnType<FakeSupabase['from']> }).from = (table) => {
      const builder = originalFrom(table);
      if (table !== 'golf_team_members') return builder;

      return {
        ...builder,
        delete: () => ({
          eq: () => ({
            eq: () => ({
              select: () => Promise.resolve({
                data: null,
                error: {
                  code: '55000',
                  message: 'This player has a saved round. Have them finish or explicitly discard it before removing them from the team.',
                },
              }),
            }),
          }),
        }),
      } as unknown as typeof builder;
    };

    await expect(removePlayerFromTeam('player-1')).resolves.toEqual({
      success: false,
      error: 'This player has a saved in-progress round. Have them finish or discard it before removing them from the team.',
      code: 'active_round_in_progress',
    });
    expect(logServerError).toHaveBeenCalledWith(
      expect.stringContaining('Roster removal protected an in-progress round'),
      expect.objectContaining({ action: 'roster.removePlayerFromTeam' }),
      'warning',
    );
  });
});

describe('updatePlayerStatus: a player with a round in progress (REC-C22)', () => {
  const refuse = (error: { code: string; message: string }) => {
    const originalFrom = fake.from.bind(fake);
    (fake as unknown as { from: (table: string) => ReturnType<FakeSupabase['from']> }).from = (table) => {
      const builder = originalFrom(table);
      if (table !== 'golf_team_members') return builder;
      const refused = { eq: () => refused, is: () => refused, select: () => Promise.resolve({ data: null, error }) };
      return Object.assign(Object.create(builder), { update: () => refused });
    };
  };
  const hold = { code: '55000', message: 'This player has a saved in-progress round. Have them finish or explicitly discard it before removing them from the team.' };
  const withRound = (round: Record<string, unknown> | null) => {
    fake = createFakeSupabase({
      user: { id: 'coach-user' },
      tables: {
        golf_coaches: [{ id: 'coach-1', user_id: 'coach-user', organization_id: 'org-1' }],
        golf_team_members: [{ id: 'membership-1', team_id: 'team-1', player_id: 'player-1', status: 'active' }],
        golf_players: [{ id: 'player-1', first_name: 'Player', last_name: 'One', user_id: 'player-user' }],
        golf_teams: [{ id: 'team-1', name: 'Team One' }],
        golf_rounds: round ? [{ id: 'round-1', player_id: 'player-1', team_id: 'team-1', status: 'in_progress', ...round }] : [],
        notifications: [],
      },
    });
  };
  const next = 'Have them finish or discard it first, so no score is lost.';

  it('names the round, and the notice the coach reads keeps the words', async () => {
    withRound({ round_date: '2026-12-20', course_name: 'Finley GC' });
    refuse(hold);
    const result = await updatePlayerStatus('player-1', 'inactive');
    expect(result).toEqual({ success: false, error: `Their Dec 20 round at Finley GC is still open. ${next}`, code: 'active_round_in_progress' });
    expect(friendlyReason(result.error)).toBe(result.error);
    expect(((await fake.from('notifications').select('*')) as unknown as { data: unknown[] }).data).toHaveLength(0);
  });

  it('leaves out a course name too long for the notice, and still says why with no round to name', async () => {
    withRound({ round_date: '2026-12-20', course_name: 'The Very Long Name of a Golf and Country Club at the Lakes'.repeat(2) });
    refuse(hold);
    expect((await updatePlayerStatus('player-1', 'inactive')).error).toBe(`Their Dec 20 round is still open. ${next}`);
    withRound(null);
    refuse(hold);
    expect((await updatePlayerStatus('player-1', 'inactive')).error).toBe(`They have a round in progress. ${next}`);
  });

  it('blames no round for any other failure', async () => {
    withRound({ round_date: '2026-12-20', course_name: 'Finley GC' });
    refuse({ code: '08006', message: 'connection failure' });
    expect(await updatePlayerStatus('player-1', 'inactive')).toEqual({ success: false, error: 'Failed to update player status' });
  });
});
