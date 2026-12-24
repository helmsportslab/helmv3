import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * getOtherTeamsUnread (messages-20): what the team switcher shows beside each team the coach is not looking at.
 *
 * Runs against a small in-memory table store that applies the filters it is sent, with the real counter
 * (countUnreadMessages), so a team, a sender or a mute the code forgets is a wrong number here.
 */

type Row = Record<string, unknown>;
const ME = 'u-coach';
const db = vi.hoisted(() => ({ tables: new Map<string, Array<Record<string, unknown>>>(), broken: new Set<string>(), reads: [] as string[] }));

function query(table: string) {
  const filters: Array<(r: Row) => boolean> = [];
  let head = false;
  db.reads.push(table);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain: any = {};
  chain.select = (_cols = '*', opts?: { head?: boolean }) => {
    head = !!opts?.head;
    return chain;
  };
  const cmp = (test: (r: Row) => boolean) => {
    filters.push(test);
    return chain;
  };
  chain.eq = (c: string, v: unknown) => cmp((r) => r[c] === v);
  chain.neq = (c: string, v: unknown) => cmp((r) => r[c] !== v);
  chain.gt = (c: string, v: string) => cmp((r) => Date.parse(String(r[c])) > Date.parse(v));
  chain.is = (c: string, v: unknown) => cmp((r) => (r[c] ?? null) === v);
  chain.in = (c: string, vs: unknown[]) => cmp((r) => vs.includes(r[c]));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  chain.then = (ok: any, bad: any) => {
    if (db.broken.has(table)) return Promise.resolve({ data: null, count: null, error: { code: '08006', message: 'read failed' } }).then(ok, bad);
    const rows = (db.tables.get(table) ?? []).filter((r) => filters.every((f) => f(r)));
    return Promise.resolve({ data: head ? null : rows, count: rows.length, error: null }).then(ok, bad);
  };
  return chain;
}

vi.mock('next/headers', () => ({ cookies: vi.fn(async () => ({ get: () => undefined, set: vi.fn() })) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: query }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _m: unknown, fn: (...a: unknown[]) => unknown) => fn }));
const logged = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server-error-logger', () => ({ logServerError: logged }));
const session = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: session }));
const switchContext = vi.hoisted(() => vi.fn());
const activeTeam = vi.hoisted(() => vi.fn());
vi.mock('@/lib/golf/resolve-team', () => ({ getCoachTeamSwitchContext: switchContext, getCoachTeams: vi.fn(async () => []) }));
vi.mock('@/lib/golf/resolve-team-server', () => ({ resolveCoachTeamIdWithCookie: activeTeam }));

import { getOtherTeamsUnread } from '../team-switcher';

const T0 = '2026-12-20T10:00:00.000Z';
const at = (min: number) => new Date(Date.parse(T0) + min * 60_000).toISOString();
let seq = 0;
const msg = (conversation_id: string, min: number, o: Row = {}): Row => ({ id: `m${seq++}`, conversation_id, sender_id: 'u-player', created_at: at(min), is_deleted: false, is_test: false, hidden_from_me: false, ...o });
const part = (conversation_id: string, o: Row = {}): Row => ({ conversation_id, user_id: ME, last_read_at: at(0), hidden_at: null, notification_level: null, muted_until: null, ...o });

beforeEach(() => {
  db.tables.clear();
  db.broken.clear();
  db.reads = [];
  logged.mockClear();
  session.mockResolvedValue({ userId: ME, coach: { id: 'c1', organization_id: 'o1' }, player: null });
  switchContext.mockResolvedValue({ teams: [{ id: 'A' }, { id: 'B' }], isHeadCoach: true, canSwitch: true });
  activeTeam.mockResolvedValue('A');
  db.tables.set('golf_conversations', [{ id: 'a1', team_id: 'A' }, { id: 'b1', team_id: 'B' }, { id: 'b2', team_id: 'B' }]);
  db.tables.set('golf_conversation_participants', [part('a1'), part('b1'), part('b2')]);
  db.tables.set('golf_messages', [msg('a1', 5), msg('b1', 5), msg('b2', 6)]);
});

describe('getOtherTeamsUnread', () => {
  it('counts each other team’s own unread, and leaves out the team on screen (Messages has that one)', async () => {
    expect(await getOtherTeamsUnread()).toEqual({ B: 2 });
  });

  it('counts as the Messages badge does: not the coach’s own, a muted chat’s, or one they hid', async () => {
    db.tables.set('golf_conversation_participants', [part('b1'), part('b2', { notification_level: 'muted' })]);
    db.tables.set('golf_messages', [msg('b1', 5), msg('b1', 6, { sender_id: ME }), msg('b1', 7, { hidden_from_me: true }), msg('b2', 6)]);
    expect(await getOtherTeamsUnread()).toEqual({ B: 1 });
  });

  it('a team with no chats of the coach’s is a true 0', async () => {
    db.tables.set('golf_conversation_participants', [part('a1')]);
    expect(await getOtherTeamsUnread()).toEqual({ B: 0 });
  });

  it.each(['golf_conversation_participants', 'golf_conversations', 'golf_messages'])('a failed read of %s is unknown, never 0', async (table) => {
    db.broken.add(table);
    expect((await getOtherTeamsUnread()).B ?? null).toBeNull();
  });

  it('reads nothing for a player, a signed out visitor, or a coach who can’t switch', async () => {
    session.mockResolvedValueOnce(null);
    expect(await getOtherTeamsUnread()).toEqual({});
    session.mockResolvedValueOnce({ userId: 'p', coach: null, player: { id: 'p1' } });
    expect(await getOtherTeamsUnread()).toEqual({});
    switchContext.mockResolvedValueOnce({ teams: [{ id: 'A' }, { id: 'B' }], isHeadCoach: false, canSwitch: false });
    expect(await getOtherTeamsUnread()).toEqual({});
    expect(db.reads).toEqual([]);
  });
});
