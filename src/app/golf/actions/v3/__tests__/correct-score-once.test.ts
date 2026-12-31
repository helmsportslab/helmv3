/**
 * A correction whose answer was lost and is sent again (30 Dec 2026): it is stored once and the player is told once. The
 * real action and notice run over a fake database; only the push and the sign-in checks are stood in for.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, user: 'coach1', bellDown: false, hold: null as null | (() => Promise<void>) }));
const push = vi.hoisted(() => vi.fn(async () => ({ success: true, delivered: 1 })));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, f: unknown) => f }));
vi.mock('@/lib/auth/verify-player-access', () => ({ verifyTeamAccess: async () => ({ allowed: true }), verifyPlayersOnTeam: async () => ({ allowed: true }) }));
vi.mock('@/lib/notifications/push', () => ({ sendPushNotification: push }));
vi.mock('@/lib/notifications/email', () => ({ sendEmailNotification: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const sb = createFakeSupabase({ tables: db.tables, user: { id: db.user } });
    return {
      ...sb,
      from: (table: string) => {
        const t = sb.from(table);
        if (table !== 'golf_qualifier_score_corrections') return t;
        return {
          ...t,
          // The database's own stamp, and a way to hold a write open while a second request runs.
          insert: (row: Row) => (async () => {
            await db.hold?.();
            return sb.from(table).insert({ ...row, corrected_at: `2026-12-30T10:00:0${db.tables[table]!.length}Z` });
          })(),
        };
      },
    };
  },
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    if (db.bellDown) throw new Error('bell down');
    return createFakeSupabase({ tables: db.tables });
  },
}));

const { correctQualifierScore } = await import('../qualifying');

const ENTRY = { qualifier_id: 'q1', player_id: 'p1', round_number: 1, total_score: 75, score_to_par: 3, note: 'Card misread' };
const stored = () => db.tables.golf_qualifier_score_corrections!.map((r) => r.total_score);
const bells = () => db.tables.notifications!.length;

beforeEach(() => {
  push.mockClear();
  db.user = 'coach1';
  db.bellDown = false;
  db.hold = null;
  db.tables = {
    golf_qualifiers: [{ id: 'q1', team_id: 't1', name: 'Fall qualifier', num_rounds: 2, selection_state: 'closed' }],
    golf_qualifier_entries: [{ qualifier_id: 'q1', player_id: 'p1' }],
    golf_qualifier_score_corrections: [],
    golf_rounds: [{ qualifier_id: 'q1', player_id: 'p1', qualifier_round_number: 1, status: 'completed', total_score: 77, created_at: '2026-12-01' }],
    golf_players: [{ id: 'p1', user_id: 'u1' }],
    notifications: [],
  };
});

describe('the same correction sent again', () => {
  it('is stored once, tells the player once, and still answers saved', async () => {
    expect(await correctQualifierScore(ENTRY)).toEqual({ ok: true, notified: true });
    expect(await correctQualifierScore(ENTRY)).toEqual({ ok: true, notified: true });
    expect(stored()).toEqual([75]);
    expect(bells()).toBe(1);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('tells a player the first request never got to tell', async () => {
    await correctQualifierScore(ENTRY);
    db.tables.notifications = [];
    push.mockClear();
    expect(await correctQualifierScore(ENTRY)).toEqual({ ok: true, notified: true });
    expect(stored()).toEqual([75]);
    expect(bells()).toBe(1);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('asks the coach to tell the player when that can’t be written, and never pushes twice', async () => {
    await correctQualifierScore(ENTRY);
    db.bellDown = true;
    expect(await correctQualifierScore(ENTRY)).toEqual({ ok: true, notified: false });
    expect(stored()).toEqual([75]);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('pushes a second time only when the first send pushed without its bell (the known limit)', async () => {
    db.bellDown = true;
    await correctQualifierScore(ENTRY);
    db.bellDown = false;
    expect(await correctQualifierScore(ENTRY)).toEqual({ ok: true, notified: true });
    expect(stored()).toEqual([75]);
    expect(bells()).toBe(1);
    expect(push).toHaveBeenCalledTimes(2);
  });

  it('answers saved, not refused, when the squad was confirmed in between', async () => {
    await correctQualifierScore(ENTRY);
    db.tables.golf_qualifiers![0]!.selection_state = 'selected';
    expect(await correctQualifierScore(ENTRY)).toEqual({ ok: true, notified: true });
    expect(await correctQualifierScore({ ...ENTRY, total_score: 74, score_to_par: 2 })).toMatchObject({ ok: false });
    expect(stored()).toEqual([75]);
  });

  it('tells the player once even while the first request is still being stored', async () => {
    let go = () => {};
    const gate = new Promise<void>((r) => (go = r));
    db.hold = () => gate;
    const both = Promise.all([correctQualifierScore(ENTRY), correctQualifierScore(ENTRY)]);
    await new Promise((r) => setTimeout(r, 0));
    go();
    expect(await both).toEqual([{ ok: true, notified: true }, { ok: true, notified: true }]);
    // The known limit: neither send could see the other's row, so both are stored. They are the same, and so is the board.
    expect(stored()).toEqual([75, 75]);
    expect(bells()).toBe(1);
    expect(push).toHaveBeenCalledTimes(1);
  });
});

describe('a correction that is not a repeat', () => {
  it.each([
    ['other strokes', { total_score: 76, score_to_par: 4 }],
    ['another to par', { score_to_par: 4 }],
    ['another note', { note: 'Signed for a 5' }],
    ['another round', { round_number: 2 }],
  ])('%s is stored and told', async (_, change) => {
    await correctQualifierScore(ENTRY);
    expect(await correctQualifierScore({ ...ENTRY, ...change })).toEqual({ ok: true, notified: true });
    expect(stored()).toHaveLength(2);
    expect(bells()).toBe(2);
    expect(push).toHaveBeenCalledTimes(2);
  });

  it('going back to an earlier score after another one is stored and told', async () => {
    await correctQualifierScore(ENTRY);
    await correctQualifierScore({ ...ENTRY, total_score: 76, score_to_par: 4 });
    await correctQualifierScore(ENTRY);
    expect(stored()).toEqual([75, 76, 75]);
    expect(bells()).toBe(3);
  });

  it('another coach’s own correction is kept as theirs', async () => {
    await correctQualifierScore(ENTRY);
    db.user = 'coach2';
    await correctQualifierScore(ENTRY);
    expect(db.tables.golf_qualifier_score_corrections!.map((r) => r.corrected_by)).toEqual(['coach1', 'coach2']);
  });

  it('a push still goes out when the bell can’t be written', async () => {
    db.bellDown = true;
    expect(await correctQualifierScore(ENTRY)).toEqual({ ok: true, notified: true });
    expect(push).toHaveBeenCalledTimes(1);
  });
});
