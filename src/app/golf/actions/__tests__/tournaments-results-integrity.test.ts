import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The Tournaments audit fixes (2026-12-01) in the coach actions: a link must be the player's own round (bug 11), an
 * immediate publish tells the event's own team and a scheduled one tells nobody yet (bug 4), and the field can't be
 * typed once the results are official (bug 3, T5). The database half is pgTAP
 * (`supabase/tests/rls/golf_tournament_results_integrity.sql`).
 */
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const state = vi.hoisted(() => ({
  /** A table's answer, or a function of the filters asked with (and whether the publish has run). */
  rows: {} as Record<string, unknown>,
  rpcError: null as { code: string; message: string } | null,
  failing: new Set<string>(),
  calls: [] as string[],
  fanout: [] as unknown[][],
}));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => fn() }));
vi.mock('@/lib/golf/tournament-fanout', () => ({ fanOutTournamentLineup: async (...a: unknown[]) => void state.fanout.push(a) }));
vi.mock('@/lib/flags', () => ({ isFlagEnabled: () => true }));
vi.mock('@/lib/auth/get-golf-dashboard-role', () => ({ getGolfDashboardRole: async () => 'coach' }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => ({ coach: { id: 'c1', organization_id: 'o1' } }) }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({ resolveCoachActiveTeamForRequest: async () => ({ status: 'ok', teamId: 'team-1' }) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn(), logServerException: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    rpc: async (fn: string) => {
      state.calls.push(`rpc ${fn}`);
      return state.rpcError ? { data: null, error: state.rpcError } : { data: '2026-11-02T12:00:00.000Z', error: null };
    },
    from: (t: string) => {
      const asked: Record<string, unknown> = {};
      const answer = () => {
        const row = state.rows[t] ?? null;
        const error = state.failing.has(t) ? { message: 'timeout' } : null;
        return { data: error ? null : typeof row === 'function' ? row(asked, state.calls.some((c) => c.startsWith('rpc '))) : row, error };
      };
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => ((asked[k] = v), q),
        in: (k: string, v: unknown) => ((asked[k] = v), q),
        maybeSingle: async () => answer(),
        then: (ok: (v: unknown) => void) => ok(answer()),
        upsert: async () => {
          state.calls.push(`upsert ${t}`);
          return { error: null };
        },
        insert: async () => {
          state.calls.push(`insert ${t}`);
          return { error: null };
        },
        update: () => {
          state.calls.push(`update ${t}`);
          return q;
        },
      };
      return q;
    },
  }),
}));

import { OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';
import { linkTournamentRound, publishTournamentLineup, saveTournamentField } from '../tournaments';

const ID = '00000000-0000-0000-0000-000000000001';
const P2 = '00000000-0000-0000-0000-000000000002';
const R3 = '00000000-0000-0000-0000-000000000003';

beforeEach(() => {
  state.calls = [];
  state.fanout = [];
  state.rpcError = null;
  state.failing.clear();
  state.rows = {
    golf_tournament_rounds: { tournament_id: 't1' },
    golf_tournament_round_lineups: [],
    golf_tournament_entries: [{ player_id: P2, role: 'lineup' }],
  };
});

describe('linkTournamentRound', () => {
  it('refuses a GolfHelm round that is not the player’s own, and writes nothing', async () => {
    state.rows.golf_rounds = { player_id: 'someone-else' };
    await expect(linkTournamentRound(ID, P2, R3)).resolves.toMatchObject({ success: false, code: 'not_their_round' });
    expect(state.calls).toEqual([]);
  });

  it('links the player’s own round', async () => {
    state.rows.golf_rounds = { player_id: P2 };
    state.rows.golf_tournaments = { holes_per_round: 18 };
    await expect(linkTournamentRound(ID, P2, R3)).resolves.toEqual({ success: true, data: null });
    expect(state.calls).toEqual(['insert golf_tournament_player_rounds']);
  });

  it('refuses a nine for an eighteen-hole event, and an eighteen for a nine-hole one, and writes nothing', async () => {
    state.rows.golf_tournaments = { holes_per_round: 18 };
    state.rows.golf_rounds = { player_id: P2, holes_played: 9 };
    await expect(linkTournamentRound(ID, P2, R3)).resolves.toMatchObject({ success: false, code: 'wrong_holes' });
    state.rows.golf_tournaments = { holes_per_round: 9 };
    state.rows.golf_rounds = { player_id: P2, holes_played: 18 };
    await expect(linkTournamentRound(ID, P2, R3)).resolves.toMatchObject({ success: false, code: 'wrong_holes' });
    expect(state.calls).toEqual([]);
  });

  it('links a nine to a nine-hole event', async () => {
    state.rows.golf_tournaments = { holes_per_round: 9 };
    state.rows.golf_rounds = { player_id: P2, holes_played: 9 };
    await expect(linkTournamentRound(ID, P2, R3)).resolves.toEqual({ success: true, data: null });
  });
});

describe('publishTournamentLineup', () => {
  // The coach coaches two teams and has team-1 open. P2, R3 and a test player are on team-1; P5 and P6 are on team-2.
  const P5 = '00000000-0000-0000-0000-000000000005';
  const P6 = '00000000-0000-0000-0000-000000000006';
  const PLAYERS = [
    { id: P2, team: 'team-1', user_id: 'user-2', is_test: false },
    { id: R3, team: 'team-1', user_id: 'user-3', is_test: null },
    { id: ID, team: 'team-1', user_id: 'user-test', is_test: true },
    { id: P5, team: 'team-2', user_id: 'user-5', is_test: false },
    { id: P6, team: 'team-2', user_id: 'user-6', is_test: false },
  ];
  const seat = (player_id: string, slot: number | null, role = 'lineup') => ({ player_id, role, slot });
  const event = (over: { team?: string; at?: string | null; was?: unknown; now?: unknown } = {}) => {
    state.rows.golf_tournaments = (_asked: unknown, published: boolean) => ({
      team_id: over.team ?? 'team-1',
      name: 'Fall Classic',
      lineup_published_at: over.at ?? null,
      lineup_published_entries: published ? (over.now ?? [seat(P2, 1)]) : (over.was ?? null),
    });
  };
  const PUBLISHED = '2026-11-01T00:00:00.000Z';

  beforeEach(() => {
    event();
    state.rows.golf_team_members = (asked: Record<string, unknown>) => (asked.status === 'active' ? PLAYERS.filter((p) => p.team === asked.team_id).map((p) => ({ player_id: p.id })) : []);
    state.rows.golf_players = (asked: { id: string[] }) => PLAYERS.filter((p) => asked.id.includes(p.id));
  });

  it('a first, immediate publish tells every active player once, on the lineup or left off it', async () => {
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: true, data: { told: 'team' } });
    expect(state.fanout).toEqual([[ID, ['user-2', 'user-3'], 'Fall Classic', true]]);
  });

  it('a coach of two teams who has the other one open tells the event’s own team, and nobody on the open one', async () => {
    event({ team: 'team-2', now: [seat(P5, 1)] });
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: true, data: { told: 'team' } });
    expect(state.fanout).toEqual([[ID, ['user-5', 'user-6'], 'Fall Classic', true]]);
  });

  it('a coach who does not coach the event’s team is refused, and nobody on either team is told', async () => {
    event({ team: 'team-2' });
    state.rpcError = { code: 'P0001', message: 'not_coach' };
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: false, code: 'not_coach' });
    expect(state.fanout).toEqual([]);
  });

  it('says which version it published over and which it left, so the open lineup can keep saving', async () => {
    state.rows.golf_tournaments = (_asked: unknown, published: boolean) => ({ team_id: 'team-1', name: 'Fall Classic', lineup_published_at: null, lineup_published_entries: null, version: published ? 8 : 7 });
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: true, data: { told: 'team', version: { was: 7, now: 8 } } });
  });

  it('who is told is read from the roster, never from the lineup', async () => {
    state.rows.golf_team_members = [];
    await publishTournamentLineup(ID);
    expect(state.fanout).toEqual([[ID, [], 'Fall Classic', true]]);
  });

  it.each([
    ['added', [seat(P2, 1)], [seat(P2, 1), seat(R3, 2)], ['user-3']],
    ['taken off', [seat(P2, 1), seat(R3, 2)], [seat(P2, 1)], ['user-3']],
    ['moved to another spot', [seat(P2, 1), seat(R3, 2)], [seat(P2, 1), seat(R3, 3)], ['user-3']],
    ['made an alternate', [seat(P2, 1), seat(R3, 2)], [seat(P2, 1), seat(R3, null, 'alternate')], ['user-3']],
    ['swapped', [seat(P2, 1), seat(R3, 2)], [seat(P2, 2), seat(R3, 1)], ['user-2', 'user-3']],
  ])('published again with a player %s, only the players whose place changed are told', async (_what, was, now, users) => {
    event({ at: PUBLISHED, was, now });
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: true, data: { told: 'changed' } });
    expect(state.fanout).toEqual([[ID, users, 'Fall Classic', false]]);
  });

  it('published again with nothing changed, nobody is told', async () => {
    event({ at: PUBLISHED, was: [seat(P2, 1)], now: [seat(P2, 1)] });
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: true, data: { told: 'unchanged' } });
    expect(state.fanout).toEqual([]);
  });

  it('published before with nothing stored of what players saw, everyone is told it changed', async () => {
    event({ at: PUBLISHED });
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: true, data: { told: 'team' } });
    expect(state.fanout).toEqual([[ID, ['user-2', 'user-3'], 'Fall Classic', false]]);
  });

  it('published now over a reveal still ahead, players have seen nothing, so it is their first', async () => {
    event({ at: '2099-01-01T00:00:00.000Z', was: [seat(P2, 1)], now: [seat(P2, 1)] });
    await publishTournamentLineup(ID);
    expect(state.fanout).toEqual([[ID, ['user-2', 'user-3'], 'Fall Classic', true]]);
  });

  it('a reveal scheduled for later tells nobody now', async () => {
    await expect(publishTournamentLineup(ID, '2099-01-01T00:00:00.000Z')).resolves.toMatchObject({ success: true, data: { told: 'later' } });
    expect(state.fanout).toEqual([]);
  });

  it.each(['golf_team_members', 'golf_players', 'golf_tournament_entries'])('when %s can’t be read nothing is published, and publishing again tells everyone it should', async (table) => {
    state.failing.add(table);
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: false, code: 'failed', error: 'The roster couldn’t be read. Try again.' });
    expect(state.calls).toEqual([]);
    expect(state.fanout).toEqual([]);
    state.failing.clear();
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: true, data: { told: 'team' } });
    expect(state.fanout).toEqual([[ID, ['user-2', 'user-3'], 'Fall Classic', true]]);
  });

  it('the lineup the publish stored decides who changed; if it can’t be read back, the one read just before does', async () => {
    state.rows.golf_tournament_entries = [seat(P2, 1), seat(R3, 2)];
    event({ at: PUBLISHED, was: [seat(P2, 1)], now: [seat(P2, 2), seat(R3, 1)] });
    await publishTournamentLineup(ID);
    state.calls = [];
    event({ at: PUBLISHED, was: [seat(P2, 1)], now: 'unreadable' });
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: true, data: { told: 'changed' } });
    expect(state.fanout.map((f) => f[1])).toEqual([['user-2', 'user-3'], ['user-3']]);
  });

  it('a reveal for later needs no roster, so an unreadable one does not stop it', async () => {
    state.failing.add('golf_team_members');
    await expect(publishTournamentLineup(ID, '2099-01-01T00:00:00.000Z')).resolves.toMatchObject({ success: true, data: { told: 'later' } });
  });
});

describe('saveTournamentField', () => {
  const rot13 = (x: string) => x.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
  const BLOCKED = rot13('lbh ner n snttbg');
  const theirs = { id: R3, rounds: [288, 290], place: 1, tied: false };

  it('refuses a team name with blocked words before anything is written: players see these names', async () => {
    state.rows.golf_tournaments = { team_id: 'team-1', official_at: null, rounds_count: 2 };
    state.rows.golf_tournament_field_teams = [{ id: R3, name: 'Duke', is_us: false }, { id: P2, name: 'Us', is_us: true }];
    const said = { success: false, code: 'language', error: OBJECTIONABLE_LANGUAGE_MESSAGE };
    await expect(saveTournamentField(ID, { us: { place: 3, tied: false }, teams: [{ ...theirs, name: BLOCKED }] })).resolves.toEqual(said);
    await expect(saveTournamentField(ID, { us: { place: 3, tied: false }, teams: [{ ...theirs, name: 'Duke' }, { ...theirs, id: null, name: BLOCKED }] })).resolves.toEqual(said);
    expect(state.calls).toEqual([]);
  });

  it('a name that is already saved doesn’t stop a place or a total from being saved', async () => {
    state.rows.golf_tournaments = { team_id: 'team-1', official_at: null, rounds_count: 2 };
    state.rows.golf_tournament_field_teams = [{ id: R3, name: BLOCKED, is_us: false }, { id: P2, name: 'Us', is_us: true }];
    const res = await saveTournamentField(ID, { us: { place: 3, tied: false }, teams: [{ ...theirs, name: BLOCKED }] });
    expect(res).not.toMatchObject({ code: 'language' });
  });

  it('refuses once the results are official, writing nothing', async () => {
    state.rows.golf_tournaments = { team_id: 'team-1', official_at: '2026-11-03T00:00:00.000Z', rounds_count: 2 };
    await expect(saveTournamentField(ID, { us: { place: 3, tied: false }, teams: [{ id: null, name: 'Duke', rounds: [288, 290], place: 1, tied: false }] })).resolves.toMatchObject({ success: false, code: 'official' });
    expect(state.calls).toEqual([]);
  });

  it('refuses more round totals than the event has rounds', async () => {
    state.rows.golf_tournaments = { team_id: 'team-1', official_at: null, rounds_count: 2 };
    await expect(saveTournamentField(ID, { us: { place: null, tied: false }, teams: [{ id: null, name: 'Duke', rounds: [288, 290, 291], place: null, tied: false }] })).resolves.toMatchObject({ success: false, code: 'invalid' });
  });
});
