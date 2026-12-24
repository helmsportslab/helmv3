import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A task is overdue when the team's own day has passed, in the zone Settings saves (settings-15). */
const { logServerError } = vi.hoisted(() => ({ logServerError: vi.fn(async (..._args: unknown[]) => {}) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError, logServerException: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock('@/app/golf/actions/player-notifications', () => ({ getPlayerHubAnnouncements: async () => ({ success: true, data: [] }) }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => ({ userId: 'u1', role: 'player', coach: null, player: { id: 'p1' } }) }));
vi.mock('@/lib/golf/resolve-team', () => ({ validateCoachTeamAccess: async () => true }));

type Outcome = { data: unknown; error: unknown };
const outcomes = new Map<string, Outcome>();
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const settle = () => outcomes.get(table) ?? { data: [], error: null };
      const node: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'in', 'gte', 'order', 'limit']) node[m] = () => node;
      node.maybeSingle = async () => settle();
      node.then = (ok: (v: Outcome) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(settle()).then(ok, no);
      return node;
    },
    rpc: async () => ({ data: [], error: null }),
  }),
}));

import { getPlayerHubSummaryData } from '../player-hub-data';
const overdue = async () => (await getPlayerHubSummaryData('t1', 'p1')).tasks.map((t) => t.status);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // 9 PM on 22 December in Los Angeles; already the 23rd in New York.
  vi.setSystemTime(new Date('2026-12-23T05:00:00Z'));
  outcomes.clear();
  outcomes.set('golf_teams', { data: { timezone: 'America/New_York' }, error: null });
  outcomes.set('golf_task_assignments', { data: [{ task_id: 'k1', status: 'pending', completed_at: null }], error: null });
  outcomes.set('golf_tasks', { data: [{ id: 'k1', title: 'Send your schedule', description: null, due_date: '2026-12-22', category: null, task_type: null }], error: null });
});
afterEach(() => vi.useRealTimers());

describe('a player hub task and the team’s own day', () => {
  it('a Pacific team’s task due today isn’t overdue at 9 PM Pacific', async () => {
    outcomes.set('golf_team_settings', { data: { timezone: 'America/Los_Angeles' }, error: null });
    expect(await overdue()).toEqual(['pending']);
  });

  it('it is overdue on an Eastern team, and on one with no zone saved', async () => {
    outcomes.set('golf_team_settings', { data: { timezone: 'America/New_York' }, error: null });
    expect(await overdue()).toEqual(['overdue']);
    outcomes.set('golf_team_settings', { data: null, error: null });
    expect(await overdue()).toEqual(['overdue']);
  });

  it('a zone that doesn’t load keeps the hub up, on Eastern, and is logged', async () => {
    outcomes.set('golf_team_settings', { data: null, error: { message: 'down' } });
    expect(await overdue()).toEqual(['overdue']);
    expect(String(logServerError.mock.calls[0]?.[0])).toMatch(/timezone read failed/);
  });
});
