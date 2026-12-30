/** MSG-C20: a player taken off the team, or marked inactive, is told once. Before, their chats vanished with no reason. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

let fake: FakeSupabase;

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => fake) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => fake) }));
vi.mock('@/lib/golf/resolve-team-server', () => ({ resolveCoachTeamIdWithCookie: vi.fn(async () => 'team-1') }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}) }));

import { logServerEvent } from '@/lib/server-error-logger';
import { removePlayerFromTeam } from '../roster';
import { updatePlayerStatus } from '../team-management';
import { categorizeNotificationRow } from '../unified-notifications-model';
import { readTeamRemovalNotice } from '@/lib/golf/team-removal-notice';

const start = (status = 'active', userId: string | null = 'player-user') => {
  fake = createFakeSupabase({
    user: { id: 'coach-user' },
    tables: {
      golf_coaches: [{ id: 'coach-1', user_id: 'coach-user', organization_id: 'org-1' }],
      golf_team_members: [{ id: 'm-1', team_id: 'team-1', player_id: 'player-1', status }],
      golf_players: [{ id: 'player-1', first_name: 'Player', last_name: 'One', user_id: userId }],
      golf_teams: [{ id: 'team-1', name: 'Varsity Golf' }],
      notifications: [],
    },
  });
};
type Row = { user_id: string; title: string; type: string; data: Record<string, unknown> };
const notices = async () => ((await fake.from('notifications').select('*')) as unknown as { data: Row[] }).data;

beforeEach(() => {
  vi.clearAllMocks();
  start();
});

describe('a player taken off the team', () => {
  it('gets one plain notice, by the team’s name, filed under Team', async () => {
    await expect(removePlayerFromTeam('player-1')).resolves.toEqual({ success: true });
    const rows = await notices();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: 'player-user', title: 'You’re no longer on Varsity Golf' });
    expect(categorizeNotificationRow(rows[0] as never)).toBe('pipeline');
  });

  it('is removed all the same when they have no account to tell', async () => {
    start('active', null);
    await expect(removePlayerFromTeam('player-1')).resolves.toEqual({ success: true });
    expect(await notices()).toHaveLength(0);
  });
});

describe('a player marked inactive', () => {
  it('gets one notice, and marking them inactive again sends no second', async () => {
    await expect(updatePlayerStatus('player-1', 'inactive')).resolves.toEqual({ success: true });
    await expect(updatePlayerStatus('player-1', 'inactive')).resolves.toEqual({ success: true });
    expect(await notices()).toHaveLength(1);
  });

  it('marked active again gets none', async () => {
    start('inactive');
    await updatePlayerStatus('player-1', 'active');
    expect(await notices()).toHaveLength(0);
  });
});

/** Another coach's write lands between this save's read and its own. */
const beforeWrite = (op: 'delete' | 'update', other: () => Promise<unknown>) => {
  const from = fake.from.bind(fake);
  let done = false;
  (fake as unknown as { from: unknown }).from = (table: string) => {
    const builder = from(table) as unknown as Record<string, (...a: unknown[]) => unknown>;
    if (table !== 'golf_team_members' || done) return builder;
    const write = builder[op]!.bind(builder);
    return Object.assign(builder, {
      [op]: (...args: unknown[]) => {
        done = true;
        void other();
        return write(...args);
      },
    });
  };
};

describe('two coaches at once', () => {
  it('a player another coach has just taken off gets no second notice, and both coaches see them gone', async () => {
    const from = fake.from.bind(fake);
    beforeWrite('delete', () => Promise.resolve(from('golf_team_members').delete().eq('id', 'm-1')));
    await expect(removePlayerFromTeam('player-1')).resolves.toEqual({ success: true });
    expect(await notices()).toHaveLength(0);
    expect(logServerEvent).not.toHaveBeenCalled();
  });

  it('a player another coach has just marked inactive gets no second notice', async () => {
    const from = fake.from.bind(fake);
    beforeWrite('update', () => Promise.resolve(from('golf_team_members').update({ status: 'inactive' }).eq('id', 'm-1')));
    await expect(updatePlayerStatus('player-1', 'inactive')).resolves.toEqual({ success: true });
    expect(await notices()).toHaveLength(0);
  });

  it('a removal that takes nothing off says so, and tells the player nothing', async () => {
    const from = fake.from.bind(fake);
    (fake as unknown as { from: unknown }).from = (table: string) => {
      const builder = from(table);
      if (table !== 'golf_team_members') return builder;
      const none = { eq: () => none, is: () => none, select: async () => ({ data: [], error: null }) };
      return Object.assign(builder, { delete: () => none, update: () => none });
    };
    expect(await removePlayerFromTeam('player-1')).toEqual({ success: false, error: 'Failed to remove player. Please try again.' });
    expect(await updatePlayerStatus('player-1', 'inactive')).toEqual({ success: false, error: 'Failed to update player status' });
    expect(await notices()).toHaveLength(0);
  });
});

describe('what Messages reads back', () => {
  it('nothing for someone no coach took off a team', async () => {
    expect(await readTeamRemovalNotice(fake as never, 'player-user')).toBeNull();
  });
});
