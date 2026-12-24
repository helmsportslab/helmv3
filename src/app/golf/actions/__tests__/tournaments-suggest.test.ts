import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const s = vi.hoisted(() => ({
  role: 'coach' as 'coach' | 'player',
  candidates: [] as Array<Record<string, unknown>>,
  linkError: null as null | { code: string; message: string },
  entries: { success: true, data: { version: 2 } } as Record<string, unknown>,
  links: [] as unknown[],
}));
const writes = vi.hoisted(() => ({ createTournament: vi.fn(), setTournamentEntries: vi.fn(), deleteTournament: vi.fn() }));
vi.mock('../tournaments', () => writes);
vi.mock('@/lib/auth/get-golf-dashboard-role', () => ({ getGolfDashboardRole: async () => s.role }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => ({ coach: { id: 'c1', organization_id: 'o1' } }) }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({ resolveCoachActiveTeamForRequest: async () => ({ status: 'ok', teamId: 'team-1' }) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn(), logServerException: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    rpc: async () => ({ data: s.candidates, error: null }),
    from: (t: string) => ({
      select: () => ({
        in: async () => ({ data: s.candidates.map((c) => ({ id: c.round_id, created_at: '2026-10-05T12:00:00Z' })), error: null }),
        eq: async () => ({ data: [{ round_event_id: 'e1', round_number: 1 }, { round_event_id: 'e2', round_number: 2 }], error: null }),
      }),
      upsert: async (rows: unknown[]) => {
        s.links.push(t, ...rows);
        return { error: s.linkError };
      },
    }),
  }),
}));

import { createTournamentFromRounds } from '../tournaments-suggest';

const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const row = (n: number, player: string, date: string) => ({ round_id: id(n), player_id: player, round_date: date, course_id: 'k1', course_name: 'Pines', holes_played: 18 });

beforeEach(() => {
  vi.clearAllMocks();
  s.role = 'coach';
  s.candidates = [row(1, 'a', '2026-10-05'), row(2, 'b', '2026-10-05'), row(3, 'c', '2026-10-05'), row(4, 'a', '2026-10-06')];
  s.linkError = null;
  s.links = [];
  writes.createTournament.mockResolvedValue({ success: true, data: { id: 't1' } });
  writes.setTournamentEntries.mockResolvedValue({ success: true, data: { version: 2 } });
  writes.deleteTournament.mockResolvedValue({ success: true, data: null });
});
const all = [1, 2, 3, 4].map(id);

describe('createTournamentFromRounds (RND-C36)', () => {
  it('makes the event, enters everyone who played and links each round to its day', async () => {
    await expect(createTournamentFromRounds(all)).resolves.toEqual({ success: true, data: { id: 't1', name: 'Tournament at Pines' } });
    expect(writes.createTournament).toHaveBeenCalledWith(expect.objectContaining({ startDate: '2026-10-05', endDate: '2026-10-06', courseId: 'k1', format: 'individual', rounds: [{ date: '2026-10-05', courseId: 'k1' }, { date: '2026-10-06', courseId: 'k1' }] }));
    expect(writes.setTournamentEntries).toHaveBeenCalledWith('t1', ['a', 'b', 'c'].map((playerId) => ({ playerId, role: 'individual' })), null);
    expect(s.links).toHaveLength(5);
    expect(s.links.at(-1)).toMatchObject({ round_event_id: 'e2', team_id: 'team-1', player_id: 'a', round_id: id(4) });
    expect(writes.deleteTournament).not.toHaveBeenCalled();
  });
  it('a player, a round already linked and a round of another team make nothing', async () => {
    s.role = 'player';
    await expect(createTournamentFromRounds(all)).resolves.toMatchObject({ code: 'not_coach' });
    s.role = 'coach';
    await expect(createTournamentFromRounds([...all, id(9)])).resolves.toMatchObject({ code: 'stale' });
    expect(writes.createTournament).not.toHaveBeenCalled();
  });
  it('a step that fails takes the new event back out', async () => {
    s.linkError = { code: '23505', message: 'taken' };
    await expect(createTournamentFromRounds(all)).resolves.toMatchObject({ success: false });
    expect(writes.deleteTournament).toHaveBeenCalledWith('t1', true);
    writes.setTournamentEntries.mockResolvedValue({ success: false, error: 'x', code: 'failed' });
    await expect(createTournamentFromRounds(all)).resolves.toMatchObject({ success: false, code: 'failed' });
    expect(writes.deleteTournament).toHaveBeenCalledTimes(2);
  });
});
