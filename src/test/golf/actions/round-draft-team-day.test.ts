import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A round started with no date is on the team's day (new-utc-day). The server's UTC day is already tomorrow each US
 * evening, so a round begun at 9 PM was filed under the next day.
 */
const written: Array<Record<string, unknown>> = [];

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: unknown) => fn }));
vi.mock('@/lib/supabase/untyped', () => ({ fromUntyped: (sb: { from: (t: string) => unknown }, t: string) => sb.from(t) }));
const ONE: Record<string, unknown> = { golf_players: { id: 'p1' }, golf_team_members: { team_id: 't1' } };
function chain(table: string) {
  const node: Record<string, unknown> = {};
  const self = () => node;
  const write = (row: Record<string, unknown>) => {
    if (table === 'golf_rounds') written.push(row);
    return node;
  };
  Object.assign(node, {
    select: self, eq: self, in: self, order: self, limit: self, is: self, not: self,
    insert: write, upsert: write, update: write,
    single: async () => ({ data: { id: 'r1' }, error: null }),
    maybeSingle: async () => ({ data: ONE[table] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ data: table === 'golf_team_settings' ? [{ team_id: 't1', timezone: 'America/Los_Angeles' }] : [], error: null, count: 0 }).then(resolve),
  });
  return node;
}
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) }, from: chain }),
}));

const save = async (setupData: Record<string, unknown>) => {
  const { saveRoundDraft } = await import('@/app/golf/actions/round-drafts');
  return saveRoundDraft({ holes: [], holesPerRound: 18, setupData } as never);
};

beforeEach(() => {
  written.length = 0;
  // 9 PM on October 3 in Los Angeles, October 4 in UTC and in New York.
  vi.useFakeTimers({ now: new Date('2026-10-04T04:30:00Z'), toFake: ['Date'] });
});
afterEach(() => void vi.useRealTimers());

describe('a round draft with no date', () => {
  it('is filed on the day it is where the team is', async () => {
    await save({ courseName: 'Test Links' });
    expect(written.map((r) => r.round_date)).toEqual(['2026-10-03']);
  });
  it('a date the player chose is kept', async () => {
    await save({ courseName: 'Test Links', roundDate: '2026-09-30' });
    expect(written.map((r) => r.round_date)).toEqual(['2026-09-30']);
  });
});
