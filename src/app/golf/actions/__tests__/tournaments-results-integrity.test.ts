import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The Tournaments audit fixes (2026-12-01) in the coach actions: a link must be the player's own round (bug 11), an
 * immediate publish tells the travelling squad and a scheduled one tells nobody yet (bug 4), and the field can't be
 * typed once the results are official (bug 3, T5). The database half is pgTAP
 * (`supabase/tests/rls/golf_tournament_results_integrity.sql`).
 */
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const state = vi.hoisted(() => ({
  rows: {} as Record<string, unknown>,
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
      return { data: '2026-11-02T12:00:00.000Z', error: null };
    },
    from: (t: string) => {
      const result = { data: state.rows[t] ?? null, error: null };
      const q: Record<string, unknown> = {
        select: () => q,
        eq: () => q,
        in: () => q,
        maybeSingle: async () => result,
        then: (ok: (v: unknown) => void) => ok(result),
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
  beforeEach(() => {
    state.rows.golf_tournaments = { name: 'Fall Classic', lineup_published_at: null };
    state.rows.golf_players = [{ user_id: 'user-2' }];
  });

  it('a first, immediate publish tells the squad', async () => {
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: true });
    expect(state.fanout).toEqual([[ID, ['user-2'], 'Fall Classic', true]]);
  });

  it('says which version it published over and which it left, so the open lineup can keep saving', async () => {
    state.rows.golf_tournaments = { name: 'Fall Classic', lineup_published_at: null, version: 7 };
    await expect(publishTournamentLineup(ID)).resolves.toMatchObject({ success: true, data: { version: { was: 7, now: 7 } } });
  });

  it('a re-publish says the lineup changed', async () => {
    state.rows.golf_tournaments = { name: 'Fall Classic', lineup_published_at: '2026-11-01T00:00:00.000Z' };
    await publishTournamentLineup(ID);
    expect(state.fanout[0]?.[3]).toBe(false);
  });

  it('a reveal scheduled for later tells nobody now', async () => {
    await publishTournamentLineup(ID, '2099-01-01T00:00:00.000Z');
    expect(state.fanout).toEqual([]);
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
