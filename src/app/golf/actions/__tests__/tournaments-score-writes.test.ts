import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Tournament scores, against a small in-memory table store: a correction changes only what the coach changed
 * (tournaments-03), a save never lands on top of a newer one (tournaments-17), and a link never replaces a saved score
 * unasked (tournaments-16).
 */
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('@/lib/auth/get-golf-dashboard-role', () => ({ getGolfDashboardRole: async () => 'coach' }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => ({ coach: { id: 'c1', organization_id: 'o1' } }) }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({ resolveCoachActiveTeamForRequest: async () => ({ status: 'ok', teamId: 'team-1' }) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn(), logServerException: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ t: {} as Record<string, Array<Record<string, unknown>>>, beforeWrite: null as null | (() => void) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (name: string) => {
      const rows = () => (db.t[name] ??= []);
      const tests: Array<(r: Row) => boolean> = [];
      let run: () => Row[] = () => rows().filter((r) => tests.every((f) => f(r)));
      const hit = () => run().map((r) => ({ ...r }));
      const race = () => {
        const f = db.beforeWrite;
        db.beforeWrite = null;
        f?.();
      };
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => (tests.push((r) => (r[k] ?? null) === v), q),
        is: (k: string, v: unknown) => (tests.push((r) => (r[k] ?? null) === v), q),
        update: (patch: Row) => {
          run = () => {
            race();
            const found = rows().filter((r) => tests.every((f) => f(r)));
            found.forEach((r) => Object.assign(r, patch));
            return found;
          };
          return q;
        },
        delete: () => {
          run = () => {
            race();
            const found = rows().filter((r) => tests.every((f) => f(r)));
            db.t[name] = rows().filter((r) => !found.includes(r));
            return found;
          };
          return q;
        },
        insert: async (row: Row) => {
          race();
          if (rows().some((r) => r.round_event_id === row.round_event_id && r.player_id === row.player_id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
          rows().push({ status: 'ok', ...row });
          return { data: null, error: null };
        },
        upsert: async (row: Row) => {
          const found = rows().find((r) => r.round_event_id === row.round_event_id && r.player_id === row.player_id);
          if (found) Object.assign(found, row);
          else rows().push({ status: 'ok', ...row });
          return { data: null, error: null };
        },
        maybeSingle: async () => ({ data: hit()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => void) => ok({ data: hit(), error: null }),
      };
      return q;
    },
  }),
}));

import { enterTournamentScore, linkTournamentRound } from '../tournaments';

const RE = '00000000-0000-0000-0000-000000000001';
const P = '00000000-0000-0000-0000-000000000002';
const CARD = '00000000-0000-0000-0000-000000000003';
const OTHER = '00000000-0000-0000-0000-000000000004';

const score = () => db.t.golf_tournament_player_rounds?.[0];
const note = () => db.t.golf_tournament_score_notes?.[0]?.note;
const saved = (row: Row) => {
  db.t.golf_tournament_player_rounds = [{ round_event_id: RE, team_id: 'team-1', player_id: P, round_id: null, entered_total: null, entered_front: null, entered_back: null, status: 'ok', wd_after_hole: null, link_source: null, ...row }];
};

beforeEach(() => {
  db.beforeWrite = null;
  db.t = {
    golf_tournament_rounds: [{ round_event_id: RE, tournament_id: 't1' }],
    golf_tournaments: [{ id: 't1', holes_per_round: 18 }],
    golf_tournament_round_lineups: [],
    golf_tournament_entries: [{ tournament_id: 't1', player_id: P, role: 'lineup' }],
    golf_rounds: [
      { id: CARD, player_id: P, holes_played: 18, total_score: 74, status: 'completed' },
      { id: OTHER, player_id: P, holes_played: 9, total_score: 38, status: 'completed' },
    ],
    golf_tournament_score_notes: [{ round_event_id: RE, player_id: P, note: 'Sore wrist' }],
  };
});

describe('a correction changes only what the coach changed (tournaments-03)', () => {
  it('a status alone keeps the linked round and the note', async () => {
    saved({ round_id: CARD, link_source: 'coach' });
    await expect(enterTournamentScore(RE, P, { status: 'dq_pending' })).resolves.toEqual({ success: true, data: null });
    expect(score()).toMatchObject({ round_id: CARD, link_source: 'coach', status: 'dq_pending' });
    expect(note()).toBe('Sore wrist');
  });

  it('a status alone keeps the total and the nines', async () => {
    saved({ entered_total: 74, entered_front: 36, entered_back: 38 });
    await enterTournamentScore(RE, P, { status: 'dq' });
    expect(score()).toMatchObject({ entered_total: 74, entered_front: 36, entered_back: 38, status: 'dq' });
  });

  it('a typed total never replaces a logged round unasked, and says what is there', async () => {
    saved({ round_id: CARD, link_source: 'coach' });
    await expect(enterTournamentScore(RE, P, { total: 73 })).resolves.toMatchObject({ success: false, code: 'score_linked', now: { total: 74, roundId: CARD } });
    expect(score()).toMatchObject({ round_id: CARD, entered_total: null });
    await expect(enterTournamentScore(RE, P, { total: 73 }, { replaceLinked: true })).resolves.toMatchObject({ success: true });
    expect(score()).toMatchObject({ round_id: null, link_source: null, entered_total: 73 });
  });

  it('Clear takes the score and its note off, and leaves no empty row', async () => {
    saved({ entered_total: 74 });
    await enterTournamentScore(RE, P, {}, { clear: true });
    expect(db.t.golf_tournament_player_rounds).toEqual([]);
    expect(db.t.golf_tournament_score_notes).toEqual([]);
  });

  it('taking back a link leaves the note, and only while that same round is still the one linked (TRN-C67)', async () => {
    saved({ round_id: CARD, link_source: 'coach' });
    const notes = structuredClone(db.t.golf_tournament_score_notes);
    await expect(enterTournamentScore(RE, P, {}, { clear: true, keepNote: true, seen: { total: null, status: 'ok', roundId: RE } })).resolves.toMatchObject({ success: false, code: 'score_changed' });
    expect(score()).toMatchObject({ round_id: CARD });
    await expect(enterTournamentScore(RE, P, {}, { clear: true, keepNote: true, seen: { total: null, status: 'ok', roundId: CARD } })).resolves.toMatchObject({ success: true });
    expect(db.t.golf_tournament_player_rounds).toEqual([]);
    expect(db.t.golf_tournament_score_notes).toEqual(notes);
  });
});

describe('a logged round is only replaced by a total (review of #3171)', () => {
  it('the nines alone are refused, and the link stays', async () => {
    saved({ round_id: CARD, link_source: 'coach' });
    await expect(enterTournamentScore(RE, P, { front: 36, back: 36 }, { replaceLinked: true })).resolves.toMatchObject({ success: false });
    await expect(enterTournamentScore(RE, P, { total: null, front: 36 }, { replaceLinked: true })).resolves.toMatchObject({ success: false });
    expect(score()).toMatchObject({ round_id: CARD, link_source: 'coach', entered_front: null });
  });
});

describe('a save never lands on top of a newer one (tournaments-17)', () => {
  it('Clear leaves a score that was saved a moment before it, and says so', async () => {
    saved({ entered_total: 74 });
    db.beforeWrite = () => Object.assign(score()!, { entered_total: 72 });
    await expect(enterTournamentScore(RE, P, {}, { clear: true, seen: { total: 74, status: 'ok', roundId: null } })).resolves.toMatchObject({ success: false, code: 'score_changed', now: { total: 72 } });
    expect(score()).toMatchObject({ entered_total: 72 });
    expect(note()).toBe('Sore wrist');
  });

  it('Clear on a player with no score just takes the note off', async () => {
    await expect(enterTournamentScore(RE, P, {}, { clear: true })).resolves.toMatchObject({ success: true });
    expect(db.t.golf_tournament_score_notes).toEqual([]);
  });

  it('a save over 74 when 72 is stored is refused and returns 72', async () => {
    saved({ entered_total: 72 });
    await expect(enterTournamentScore(RE, P, { total: 75 }, { seen: { total: 74, status: 'ok', roundId: null } })).resolves.toMatchObject({ success: false, code: 'score_changed', now: { total: 72, status: 'ok' } });
    expect(score()).toMatchObject({ entered_total: 72 });
  });

  it('a save that lands between the read and the write is kept too', async () => {
    saved({ entered_total: 74 });
    db.beforeWrite = () => Object.assign(score()!, { entered_total: 72 });
    await expect(enterTournamentScore(RE, P, { total: 75 }, { seen: { total: 74, status: 'ok', roundId: null } })).resolves.toMatchObject({ code: 'score_changed', now: { total: 72 } });
    expect(score()).toMatchObject({ entered_total: 72 });
  });

  it('two first scores at once: the second is told about the first', async () => {
    db.beforeWrite = () => saved({ entered_total: 71 });
    await expect(enterTournamentScore(RE, P, { total: 75 }, { seen: null })).resolves.toMatchObject({ code: 'score_changed', now: { total: 71 } });
  });

  it('a linked card that moved on as it is played is not a clash', async () => {
    saved({ round_id: CARD, link_source: 'player' });
    await expect(enterTournamentScore(RE, P, { status: 'wd' }, { seen: { total: null, status: 'ok', roundId: CARD } })).resolves.toMatchObject({ success: true });
  });
});

describe('a link never replaces a saved score unasked (tournaments-16)', () => {
  it('a different entered score is refused with what is there, and nothing is written', async () => {
    saved({ entered_total: 72 });
    await expect(linkTournamentRound(RE, P, CARD)).resolves.toMatchObject({ success: false, code: 'score_exists', now: { total: 72 } });
    expect(score()).toMatchObject({ entered_total: 72, round_id: null });
    await expect(linkTournamentRound(RE, P, CARD, true)).resolves.toMatchObject({ success: true });
    expect(score()).toMatchObject({ entered_total: null, round_id: CARD, link_source: 'coach' });
  });

  it('a nine-hole round can’t fill an 18-hole round', async () => {
    await expect(linkTournamentRound(RE, P, OTHER)).resolves.toMatchObject({ success: false, code: 'holes_differ' });
    expect(score()).toBeUndefined();
  });

  it('with no score there it links at once, and a status set before is kept', async () => {
    saved({ status: 'wd', wd_after_hole: 12 });
    await expect(linkTournamentRound(RE, P, CARD)).resolves.toMatchObject({ success: true });
    expect(score()).toMatchObject({ round_id: CARD, status: 'wd', wd_after_hole: 12 });
  });
});
