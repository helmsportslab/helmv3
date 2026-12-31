/**
 * Re-check reads finds the team from the coach's own staff rows, so a coach whose profile names no organization can run
 * it. The sign-in check and the engine's rate limit still come first. The team resolver is the real one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  session: null as unknown,
  gate: vi.fn(),
  staff: [] as Array<{ team_id: string }>,
  orgTeams: [] as Array<{ id: string }>,
  reads: [] as Array<{ table: string; filters: Record<string, unknown> }>,
}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, impl: unknown) => impl }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => h.session }));
vi.mock('@/lib/auth/action-rate-limit', () => ({ gateCoachHelmEngineCall: h.gate }));

function client() {
  return {
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      h.reads.push({ table, filters });
      const rows = table === 'golf_team_coach_staff' ? h.staff : table === 'golf_teams' ? h.orgTeams : [];
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => ((filters[c] = v), q),
        in: () => q,
        order: () => q,
        then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok, no),
      };
      return q;
    },
  };
}
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => client() }));

import { refreshTeamAnalysisAsCoach } from '../insights-coachhelm';

const coach = (organization_id: string | null) => ({ userId: 'u1', role: 'coach', coach: { id: 'c1', organization_id }, player: null });
const rosterRead = () => h.reads.find((r) => r.table === 'golf_team_members');

beforeEach(() => {
  h.session = coach(null);
  h.gate.mockReset().mockResolvedValue({ allowed: true });
  h.staff = [{ team_id: 't1' }];
  h.orgTeams = [];
  h.reads.length = 0;
});

describe('refreshTeamAnalysisAsCoach: which team', () => {
  it('a coach on a team with no organization can run it, on that team', async () => {
    expect(await refreshTeamAnalysisAsCoach()).toMatchObject({ success: true, playersAnalyzed: 0 });
    expect(rosterRead()?.filters).toMatchObject({ team_id: 't1', status: 'active' });
    expect(h.gate).toHaveBeenCalledWith('c1');
  });

  it('a coach on no team is refused, and no roster is read', async () => {
    h.staff = [];
    expect(await refreshTeamAnalysisAsCoach()).toEqual({ success: false, error: 'Coach has no team' });
    expect(rosterRead()).toBeUndefined();
  });

  it('over the limit is refused before any team is looked up', async () => {
    h.gate.mockResolvedValue({ allowed: false, error: 'Too many' });
    expect(await refreshTeamAnalysisAsCoach()).toEqual({ success: false, error: 'Too many' });
    expect(h.reads).toEqual([]);
  });

  it('someone who is not a signed-in coach is refused before the limit is counted', async () => {
    h.session = null;
    expect(await refreshTeamAnalysisAsCoach()).toEqual({ success: false, error: 'Unauthorized' });
    expect(h.gate).not.toHaveBeenCalled();
  });
});
