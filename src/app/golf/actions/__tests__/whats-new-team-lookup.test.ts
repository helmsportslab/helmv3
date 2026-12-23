import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * CH-13231 / CH-13385. What's new resolved the coach's team as a team id or null, so a lookup that failed told a coach
 * on a team "you aren't on a team". The lookup is now three ways: a failed one fails the action (the page says What's
 * new didn't load, with Try again), and only a coach with genuinely no team gets `noTeam`.
 */
const mocks = vi.hoisted(() => ({
  session: { coach: { id: 'coach-1', organization_id: 'org-1' as string | null } } as unknown,
  /** What each table answers; a table not named answers no rows. */
  tables: {} as Record<string, { data: unknown; error: unknown }>,
  resolveTeam: vi.fn(),
  logServerError: vi.fn(async (..._args: unknown[]) => {}),
}));

vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn(async () => mocks.session) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ from: (table: string) => query(mocks.tables[table] ?? { data: [], error: null }) })) }));

/** A query that takes any filter and answers the table's rows. */
function query(answer: { data: unknown; error: unknown }): unknown {
  const q: unknown = new Proxy({}, { get: (_t, key) => (key === 'then' ? (done: (a: unknown) => unknown) => Promise.resolve(answer).then(done) : () => q) });
  return q;
}
vi.mock('@/lib/server-error-logger', () => ({ logServerError: mocks.logServerError }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({ resolveCoachActiveTeamForRequest: mocks.resolveTeam }));

import { getWhatsNewForCoach } from '@/app/golf/actions/whats-new';

beforeEach(() => {
  mocks.session = { coach: { id: 'coach-1', organization_id: 'org-1' } };
  mocks.tables = {};
  mocks.resolveTeam.mockReset();
  mocks.logServerError.mockClear();
});

describe('the What’s new team lookup', () => {
  it('CH-13231 a team lookup that failed fails the action and is logged, never noTeam', async () => {
    mocks.resolveTeam.mockResolvedValue({ status: 'failed' });
    const res = await getWhatsNewForCoach();
    expect(res).toEqual({ success: false, error: 'Could not resolve the coach’s team' });
    expect(res.noTeam).toBeUndefined();
    expect(mocks.resolveTeam).toHaveBeenCalledWith('org-1', 'coach-1');
    expect(mocks.logServerError).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ action: 'getWhatsNewForCoach.team', featureArea: 'whats-new' }));
  });

  it('CH-13385 a coach with genuinely no team gets noTeam, not a failure', async () => {
    mocks.resolveTeam.mockResolvedValue({ status: 'none' });
    await expect(getWhatsNewForCoach()).resolves.toEqual({ success: true, items: [], truncated: false, noTeam: true });
    expect(mocks.logServerError).not.toHaveBeenCalled();
  });

  it('CH-13385 a coach with no organisation gets noTeam without a lookup', async () => {
    mocks.session = { coach: { id: 'coach-1', organization_id: null } };
    await expect(getWhatsNewForCoach()).resolves.toMatchObject({ success: true, noTeam: true });
    expect(mocks.resolveTeam).not.toHaveBeenCalled();
  });
});

describe('the zone What’s new writes its times in', () => {
  beforeEach(() => mocks.resolveTeam.mockResolvedValue({ status: 'found', teamId: 't1' }));

  it('SET-C27 is the one Settings saves, not the old copy on the team', async () => {
    mocks.tables = {
      golf_teams: { data: { timezone: 'America/New_York' }, error: null },
      golf_team_settings: { data: { timezone: 'America/Los_Angeles' }, error: null },
    };
    await expect(getWhatsNewForCoach()).resolves.toMatchObject({ success: true, timeZone: 'America/Los_Angeles' });
  });

  it('SET-C27 is the viewer’s own (null) when the settings didn’t load', async () => {
    mocks.tables = {
      golf_teams: { data: { timezone: 'America/New_York' }, error: null },
      golf_team_settings: { data: null, error: { message: 'no' } },
    };
    await expect(getWhatsNewForCoach()).resolves.toMatchObject({ success: true, timeZone: null });
  });
});
