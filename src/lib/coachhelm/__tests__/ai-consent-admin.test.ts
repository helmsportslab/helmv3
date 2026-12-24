/**
 * Reading other people's CoachHelm AI consent with the service role (ai-consent-admin.ts): batched, deduplicated, and
 * fail-closed for every person whose answer can't be read.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aiConsentPatch } from '../ai-consent';

const logServerError = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => undefined));
vi.mock('@/lib/server-error-logger', () => ({ logServerError }));
beforeEach(() => logServerError.mockClear());

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    throw new Error('no service role in this environment');
  },
}));

import { composeSubjectConsented, playerHasAiConsent, readAiConsentForUsers, readPlayersAiConsent, readPlayersWhoDeclinedAi } from '../ai-consent-admin';

type Admin = Parameters<typeof readAiConsentForUsers>[1];

/** `rpc: true` answers `golf_ai_consent_of` from `users`; without it the function is missing, as before the migration. */
function fakeAdmin(opts: { players?: Record<string, string | null>; users?: Record<string, unknown>; failUsers?: string[]; throwUsers?: string[]; failQuery?: boolean; rpc?: boolean }) {
  const lookups: string[] = [];
  const rpcCalls: string[][] = [];
  const inCalls: string[][] = [];
  const admin = {
    rpc: async (_name: string, args: { p_user_ids: string[] }) => {
      rpcCalls.push(args.p_user_ids);
      if (!opts.rpc) return { data: null, error: { code: 'PGRST202' } };
      return {
        data: args.p_user_ids.filter((id) => id in (opts.users ?? {})).map((id) => ({ user_id: id, consent: (opts.users![id] as Record<string, unknown>).coachhelm_ai_consent ?? null })),
        error: null,
      };
    },
    auth: {
      admin: {
        getUserById: async (id: string) => {
          lookups.push(id);
          if (opts.throwUsers?.includes(id)) throw new Error('network');
          if (opts.failUsers?.includes(id)) return { data: { user: null }, error: { message: 'boom' } };
          return { data: { user: { id, user_metadata: opts.users?.[id] ?? {} } }, error: null };
        },
      },
    },
    from: () => ({
      select: () => ({
        in: async (_c: string, ids: string[]) => {
          inCalls.push(ids);
          if (opts.failQuery) return { data: null, error: { message: 'down' } };
          return { data: ids.filter((id) => id in (opts.players ?? {})).map((id) => ({ id, user_id: opts.players![id] })), error: null };
        },
      }),
    }),
  };
  return { admin: admin as unknown as Admin, lookups, inCalls, rpcCalls };
}

describe('readAiConsentForUsers', () => {
  it('answers for every id asked, once each, and only a current grant is yes', async () => {
    const { admin, lookups } = fakeAdmin({
      users: { a: aiConsentPatch('granted'), b: aiConsentPatch('declined'), c: {} },
      failUsers: ['d'],
      throwUsers: ['e'],
    });
    const out = await readAiConsentForUsers(['a', 'b', 'a', 'c', 'd', 'e', ''], admin);
    expect(Object.fromEntries(out)).toEqual({ a: true, b: false, c: false, d: false, e: false });
    expect(lookups.sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    // One warning for the batch (an error and a throw), with counts and no ids.
    expect(logServerError).toHaveBeenCalledTimes(1);
    const [message, ctx, severity] = logServerError.mock.calls[0]!;
    expect(message).toMatch(/auth lookups failed \(2 of 5\)/);
    expect(ctx).toEqual({ action: 'coachhelm.aiConsent.read', featureArea: 'coachhelm_ai', handled: true });
    expect(severity).toBe('warning');
  });

  it('a batch where every lookup works logs nothing', async () => {
    const { admin } = fakeAdmin({ users: { a: aiConsentPatch('granted') } });
    await readAiConsentForUsers(['a'], admin);
    expect(logServerError).not.toHaveBeenCalled();
  });

  it('with no service role available, everyone is a no (and nothing throws)', async () => {
    const out = await readAiConsentForUsers(['a']);
    expect(out.get('a')).toBe(false);
    expect(logServerError).toHaveBeenCalledTimes(1);
    expect(String(logServerError.mock.calls[0]![0])).toMatch(/service-role client could not be created/);
  });

  it('an empty batch makes no lookups', async () => {
    const { admin, lookups } = fakeAdmin({});
    expect((await readAiConsentForUsers([], admin)).size).toBe(0);
    expect(lookups).toEqual([]);
  });
});

describe('readPlayersAiConsent', () => {
  it('reads profiles in chunks, then each linked account once', async () => {
    const ids = Array.from({ length: 205 }, (_, i) => `p${i}`);
    const players = Object.fromEntries(ids.map((id) => [id, id === 'p3' ? null : `u-${id === 'p1' || id === 'p2' ? 'shared' : id}`]));
    const { admin, inCalls, lookups } = fakeAdmin({ players, users: { 'u-shared': aiConsentPatch('granted'), 'u-p0': aiConsentPatch('granted') } });
    const out = await readPlayersAiConsent(ids, admin);
    expect(inCalls.map((c) => c.length)).toEqual([100, 100, 5]);
    expect(out.get('p0')).toBe(true);
    expect(out.get('p1')).toBe(true);
    expect(out.get('p2')).toBe(true);
    // No account of their own: never looked up, a no.
    expect(out.get('p3')).toBe(false);
    expect(out.get('p4')).toBe(false);
    expect(lookups.filter((u) => u === 'u-shared')).toHaveLength(1);
    expect(out.size).toBe(205);
  });

  it('a failed profile read is a no for that chunk', async () => {
    const { admin, lookups } = fakeAdmin({ players: { p1: 'u1' }, users: { u1: aiConsentPatch('granted') }, failQuery: true });
    expect(await playerHasAiConsent('p1', admin)).toBe(false);
    expect(lookups).toEqual([]);
  });
});

describe('composeSubjectConsented', () => {
  it('asks the player when there is one, else the coach, else refuses', async () => {
    const { admin } = fakeAdmin({ players: { p1: 'u1', c1: 'u2' }, users: { u1: aiConsentPatch('granted'), u2: aiConsentPatch('granted') } });
    expect(await composeSubjectConsented({ player_id: 'p1', coach_id: null }, admin)).toBe(true);
    // The fake serves both profile tables from one map, so c1 resolves to u2.
    expect(await composeSubjectConsented({ player_id: null, coach_id: 'c1' }, admin)).toBe(true);
    expect(await composeSubjectConsented({ player_id: null, coach_id: null }, admin)).toBe(false);
  });
});

describe('readPlayersWhoDeclinedAi (whose rounds a coach\u2019s Ask leaves out)', () => {
  it('only a no is declined: a yes, no answer yet and no account of their own are included', async () => {
    const { admin } = fakeAdmin({
      players: { yes: 'u-yes', no: 'u-no', unasked: 'u-unasked', unlinked: null },
      users: { 'u-yes': aiConsentPatch('granted'), 'u-no': aiConsentPatch('declined'), 'u-unasked': {} },
    });
    const out = await readPlayersWhoDeclinedAi(['yes', 'no', 'unasked', 'unlinked'], admin);
    expect([...out.declined]).toEqual(['no']);
    expect([...out.unread]).toEqual([]);
    expect(logServerError).not.toHaveBeenCalled();
  });

  it('a no given to an older version of the wording is still a no', async () => {
    const patch = aiConsentPatch('declined') as unknown as Record<string, Record<string, unknown>>;
    const key = Object.keys(patch)[0]!;
    const { admin } = fakeAdmin({ players: { p: 'u' }, users: { u: { [key]: { ...patch[key], version: 0 } } } });
    expect([...(await readPlayersWhoDeclinedAi(['p'], admin)).declined]).toEqual(['p']);
  });

  it('a choice that can\u2019t be read is reported as unread, with one warning', async () => {
    const { admin } = fakeAdmin({ players: { a: 'ua', b: 'ub', c: 'uc' }, users: { uc: aiConsentPatch('granted') }, failUsers: ['ua'], throwUsers: ['ub'] });
    const out = await readPlayersWhoDeclinedAi(['a', 'b', 'c'], admin);
    expect([...out.unread].sort()).toEqual(['a', 'b']);
    expect(out.declined.size).toBe(0);
    expect(logServerError).toHaveBeenCalledTimes(1);
  });

  it('a failed player read, or no service role, leaves everyone unread', async () => {
    const { admin } = fakeAdmin({ players: { a: 'ua' }, failQuery: true });
    expect([...(await readPlayersWhoDeclinedAi(['a'], admin)).unread]).toEqual(['a']);
    expect([...(await readPlayersWhoDeclinedAi(['a'])).unread]).toEqual(['a']);
    const none = await readPlayersWhoDeclinedAi([]);
    expect(none.declined.size + none.unread.size).toBe(0);
  });
});

describe('the choice read in the database', () => {
  it('answers without the auth admin API, so an account that API cannot load is still read', async () => {
    const { admin, lookups, rpcCalls } = fakeAdmin({
      rpc: true,
      players: { open: 'u-open', no: 'u-no', yes: 'u-yes' },
      users: { 'u-open': {}, 'u-no': aiConsentPatch('declined'), 'u-yes': aiConsentPatch('granted') },
      failUsers: ['u-open', 'u-no', 'u-yes'],
    });
    const out = await readPlayersWhoDeclinedAi(['open', 'no', 'yes'], admin);
    expect([...out.declined]).toEqual(['no']);
    expect([...out.unread]).toEqual([]);
    expect(Object.fromEntries(await readAiConsentForUsers(['u-no', 'u-yes'], admin))).toEqual({ 'u-no': false, 'u-yes': true });
    expect(rpcCalls).toHaveLength(2);
    expect(lookups).toEqual([]);
    expect(logServerError).not.toHaveBeenCalled();
  });

  it('an account it does not return is unread, not a yes', async () => {
    const { admin } = fakeAdmin({ rpc: true, players: { gone: 'u-gone' } });
    expect([...(await readPlayersWhoDeclinedAi(['gone'], admin)).unread]).toEqual(['gone']);
  });
});
