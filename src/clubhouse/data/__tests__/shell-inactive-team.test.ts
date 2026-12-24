import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** SET-C6: a player marked inactive has no team id, so the shell names the team they are still on for every page. */

vi.mock('server-only', () => ({}));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../../lib/track-server', () => ({ chLogServer: logServer }));
vi.mock('@/lib/coachhelm/core/gate', () => ({ isCoachHelmEnabledForCoach: vi.fn(async () => ({ effectivelyEnabled: false })) }));
const inactive = vi.hoisted(() => vi.fn());
vi.mock('@/lib/golf/own-inactive-team', () => ({ ownInactiveTeam: inactive }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));

import { loadClubhouseShell } from '../shell';

beforeEach(() => {
  logServer.mockClear();
  inactive.mockReset();
});
afterEach(() => {
  tables.current = {};
});

describe('the shell for a player with no active place', () => {
  it('names the team they are still on', async () => {
    inactive.mockResolvedValue({ data: { teamId: 't1', name: 'Tar Heel Golf' }, error: null });
    expect(await loadClubhouseShell(undefined, 'p1', null)).toEqual({ pendingJoinRequests: null, inactiveTeam: { name: 'Tar Heel Golf' } });
    expect(inactive).toHaveBeenCalledWith('p1');
  });

  it('a failed read names no team and is logged', async () => {
    const error = { code: '57014', message: 'timeout' };
    inactive.mockResolvedValue({ data: null, error });
    expect((await loadClubhouseShell(undefined, 'p1', null)).inactiveTeam).toBeNull();
    expect(logServer).toHaveBeenCalledWith('shell', 'ownInactiveTeam', error, 'team_members');
  });

  it('asks nothing extra for a player on a team, or for anyone without a player record', async () => {
    await loadClubhouseShell('t1', 'p1', null);
    await loadClubhouseShell(undefined, null, 'c1');
    expect(inactive).not.toHaveBeenCalled();
  });
});
