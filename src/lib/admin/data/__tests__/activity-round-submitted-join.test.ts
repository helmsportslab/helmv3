import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

// A chainable query builder that records the table and select string, and resolves to the given rows.
const selects: Array<{ table: string; select: string }> = [];
const rows: Record<string, unknown[]> = {
  golf_rounds: [
    {
      id: 'r1',
      created_at: '2026-12-18T18:49:10Z',
      total_score: 78,
      score_to_par: 6,
      course_name: 'Pine Needles',
      team_id: 't1',
      golf_players: { first_name: 'A', last_name: 'B' },
      golf_teams: { name: 'UNCW' },
    },
  ],
};
const builder = (table: string) => {
  const q: Record<string, unknown> = {};
  const chain = () => q;
  for (const m of ['eq', 'order', 'limit', 'lt', 'in', 'neq', 'gte', 'lte', 'not', 'is']) q[m] = chain;
  q.select = (s: string) => {
    selects.push({ table, select: s });
    return q;
  };
  q.then = (resolve: (v: unknown) => unknown) => resolve({ data: rows[table] ?? [], error: null });
  return q;
};
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: builder }) }));
vi.mock('@/lib/admin/data/team-scope', () => ({ resolveTeamUserIds: vi.fn(), resolveTeamConversationIds: vi.fn() }));

import { fetchGolfActivity } from '@/lib/admin/data/activity';

describe('Bridge activity: submitted rounds', () => {
  beforeEach(() => {
    selects.length = 0;
  });

  // golf_rounds reaches golf_teams directly and through junction tables (golf_round_live, golf_coach_reads, ...), so an
  // unnamed `golf_teams(name)` embed fails with PGRST201 in production (Sentry JAVASCRIPT-NEXTJS-1NS).
  it('names the golf_rounds -> golf_teams foreign key and still reads the team name', async () => {
    const page = await fetchGolfActivity({ types: ['round_submitted'], limit: 12 });
    const roundSelect = selects.find((s) => s.table === 'golf_rounds')?.select ?? '';
    expect(roundSelect).toContain('golf_teams!golf_rounds_team_id_fkey(name)');
    expect(roundSelect).not.toMatch(/golf_teams\(name\)/);
    expect(JSON.stringify(page)).toContain('UNCW');
  });
});
