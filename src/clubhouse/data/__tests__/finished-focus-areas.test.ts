import { beforeEach, expect, it, vi } from 'vitest';

/* What's new sends "Focus area completed" to the player's Goals page, so the page's read has to include finished ones. */
vi.mock('server-only', () => ({}));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfAuthUser: async () => ({ user: { id: 'u1' }, degraded: false }) }));
vi.mock('@/lib/auth/verify-player-access', () => ({ verifyPlayerAccess: async () => ({ allowed: true, reason: 'coach' }) }));
vi.mock('@/app/golf/actions/stats-data', () => ({
  getDetailedStats: vi.fn(async () => null),
  getSprayChartData: vi.fn(async () => ({ driving: { plottedShots: 0, summaryBands: [] }, approach: { plottedShots: 0, summaryBands: [] } })),
}));

import { filterFor } from '../stats-filter';
import { loadPlayerProfile } from '../stats-player';

const AREA = { baseline_value: 50, current_value: 62, target_value: 60, target_metric: 'gir_pct' };
const AREAS = ['active', 'proposed', 'completed', 'declined'].map((status) => ({ id: status, title: `Area ${status}`, status, ...AREA }));

beforeEach(() => {
  tables.current = {
    golf_teams: { data: { name: 'Varsity', gender: 'women' } },
    golf_players: { data: { id: 'ann', first_name: 'Ann', last_name: 'Test' } },
    golf_team_members: { data: [{ player_id: 'ann', status: 'active', player: { id: 'ann', first_name: 'Ann', last_name: 'Test', graduation_year: 2028 } }] },
    golf_player_focus_areas: (filters) => {
      const wanted = filters.find(([key, args]) => key === 'in' && args[0] === 'status')?.[1][1] as string[] | undefined;
      return { data: AREAS.filter((a) => !wanted || wanted.includes(a.status)) };
    },
  };
});

it.each(['coach', 'player'] as const)('a finished focus area reaches the %s’s page; a declined one does not', async (viewer) => {
  const data = await loadPlayerProfile({ viewer, teamId: 't1', playerId: 'ann', window: 'season', filter: filterFor('season') });
  expect(data!.focusAreas.map((f) => f.status)).toEqual(['active', 'proposed', 'completed']);
});
