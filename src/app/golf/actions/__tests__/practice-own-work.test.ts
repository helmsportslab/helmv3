import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Practice follow-up action (RULES F3): it refuses before touching the database when nobody is signed in or the line isn't
 * the player's own, and a tick kept on a phone is saved only for the person who marked it.
 */
type Result = { data: unknown; error: { message: string; code?: string } | null };
const answers = new Map<string, Result[]>();
const calls: Array<{ table: string; op: string }> = [];
const next = (table: string): Result => answers.get(table)?.shift() ?? { data: null, error: null };
let user: { id: string } | null = { id: 'u1' };

function from(table: string) {
  const op = 'select';
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    limit: () => chain,
    order: () => chain,
    maybeSingle: () => (calls.push({ table, op }), Promise.resolve(next(table))),
    then: (ok: (r: Result) => unknown, bad: (e: unknown) => unknown) => (calls.push({ table, op }), Promise.resolve(next(table)).then(ok, bad)),
  };
  return chain;
}
const rpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc: (...a: unknown[]) => rpc(...a), auth: { getUser: async () => ({ data: { user }, error: null }) } }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));

import { setOwnWorkDone } from '../practice-own-work';

const set = (table: string, ...r: Result[]) => answers.set(table, r);
beforeEach(() => {
  answers.clear();
  calls.length = 0;
  rpc.mockReset();
  user = { id: 'u1' };
});

describe('setOwnWorkDone', () => {
  it('refuses when nobody is signed in, before any read', async () => {
    user = null;
    const r = await setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true });
    expect(r.success).toBe(false);
    expect(calls).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a signed-in account with no player', async () => {
    set('golf_players', { data: null, error: null });
    const r = await setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true });
    expect(r.success).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a line that is not the player’s own on the live plan (RLS answered nothing)', async () => {
    set('golf_players', { data: { id: 'p1' }, error: null });
    set('golf_practice_plan_lines', { data: null, error: null });
    const r = await setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true });
    expect(r).toMatchObject({ success: false, error: 'That isn’t on your plan any more.' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('marks the player’s own line through the database function', async () => {
    set('golf_players', { data: { id: 'p1' }, error: null });
    set('golf_practice_plan_lines', { data: { block_id: 'o' }, error: null });
    rpc.mockResolvedValue({ data: '2026-12-01T20:00:00Z', error: null });
    const r = await setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true });
    expect(r).toMatchObject({ success: true, doneAt: '2026-12-01T20:00:00Z' });
    expect(rpc).toHaveBeenCalledWith('golf_practice_line_done_set', { p_plan_id: 'pl', p_block_id: 'o', p_done: true });
  });

  it('says it failed when the database refuses', async () => {
    set('golf_players', { data: { id: 'p1' }, error: null });
    set('golf_practice_plan_lines', { data: { block_id: 'o' }, error: null });
    rpc.mockResolvedValue({ data: null, error: { message: 'practice_plan_forbidden', code: '42501' } });
    expect(await setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true })).toMatchObject({ success: false, code: 'CH-17010' });
  });
});

describe('a tick kept on a phone', () => {
  it.each([
    ['another person is signed in', { id: 'u2' }],
    ['nobody is signed in', null],
  ])('is not saved when %s: it is still the player’s to send', async (_when, signedIn) => {
    user = signedIn;
    await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true, writerId: 'u1' })).resolves.toMatchObject({ success: false, notWriter: true });
    expect(calls).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  const myLine = () => {
    set('golf_players', { data: { id: 'p1' }, error: null });
    set('golf_practice_plan_lines', { data: { block_id: 'o' }, error: null });
  };

  it('is saved for the person who marked it', async () => {
    myLine();
    rpc.mockResolvedValue({ data: '2026-12-22T15:00:00Z', error: null });
    await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true, writerId: 'u1' })).resolves.toMatchObject({ success: true });
  });

  it('tells a failure that may pass from a refusal', async () => {
    myLine();
    rpc.mockResolvedValue({ data: null, error: { code: '57014', message: 'statement timeout' } });
    await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true })).resolves.toMatchObject({ success: false, retry: true });
    set('golf_players', { data: null, error: { message: 'timeout' } });
    await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true })).resolves.toMatchObject({ success: false, retry: true });
    myLine();
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'practice_plan_forbidden' } });
    const refused = await setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true });
    expect(refused).toMatchObject({ success: false });
    expect(refused).not.toHaveProperty('retry');
  });

  it('says who has to be signed in, in words the person holding the phone can act on', async () => {
    user = { id: 'u2' };
    await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true, writerId: 'u1' })).resolves.toMatchObject({ error: 'Someone else is signed in now. Reload the page to go on.' });
    user = null;
    await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true, writerId: 'u1' })).resolves.toMatchObject({ error: 'Not signed in.', notWriter: true });
  });

  describe('that takes a mark off', () => {
    const at = (t: string) => Date.parse(`2026-12-22T${t}:00Z`);
    const ownWork = (doneAt: Result) => {
      set('golf_players', { data: { id: 'p1' }, error: null });
      set('golf_practice_plan_lines', { data: { block_id: 'o' }, error: null });
      set('golf_practice_plan_line_done', doneAt);
    };
    const wrote = () => rpc.mock.calls.map(([fn]) => fn as string);
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(at('16:00'));
      rpc.mockResolvedValue({ data: null, error: null });
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    const off = { done: false, writerId: 'u1', keptAt: at('15:00'), sentAt: at('16:00') };

    it('never undoes own work marked done since', async () => {
      ownWork({ data: { done_at: '2026-12-22T15:30:00Z' }, error: null });
      const r = await setOwnWorkDone({ planId: 'pl', blockId: 'o', ...off });
      expect(r).toMatchObject({ success: false, code: 'CH-17010', error: 'This was marked done since, so it stays done.' });
      expect(r).not.toHaveProperty('retry');
      expect(wrote()).toEqual([]);
    });

    it('goes when the work was marked done before it, or isn’t done at all', async () => {
      ownWork({ data: { done_at: '2026-12-22T14:30:00Z' }, error: null });
      await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', ...off })).resolves.toMatchObject({ success: true });
      ownWork({ data: null, error: null });
      await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', ...off })).resolves.toMatchObject({ success: true });
      expect(wrote()).toHaveLength(2);
    });

    it('is read on the server’s clock: a phone five minutes slow can still take a mark off', async () => {
      const slow = 5 * 60_000;
      const kept = { ...off, keptAt: at('15:01') - slow, sentAt: at('16:00') - slow };
      ownWork({ data: { done_at: '2026-12-22T15:00:00Z' }, error: null });
      await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', ...kept })).resolves.toMatchObject({ success: true });
      ownWork({ data: { done_at: '2026-12-22T15:00:00Z' }, error: null });
      await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', ...kept, keptAt: at('14:59') - slow })).resolves.toMatchObject({ success: false });
    });

    it('waits on the phone when what is saved can’t be read', async () => {
      ownWork({ data: null, error: { message: 'timeout' } });
      await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', ...off })).resolves.toMatchObject({ success: false, retry: true });
      expect(wrote()).toEqual([]);
    });

    it('a tap made now, or a kept done, never reads the saved mark first', async () => {
      ownWork({ data: null, error: null });
      await setOwnWorkDone({ planId: 'pl', blockId: 'o', done: false, writerId: 'u1' });
      ownWork({ data: null, error: null });
      await setOwnWorkDone({ planId: 'pl', blockId: 'o', ...off, done: true });
      expect(calls.filter((c) => c.table === 'golf_practice_plan_line_done')).toEqual([]);
      expect(wrote()).toHaveLength(2);
    });

    it('is refused when its time isn’t one', async () => {
      await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', ...off, keptAt: Number.NaN })).resolves.toMatchObject({ success: false });
      await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', ...off, sentAt: Number.NaN })).resolves.toMatchObject({ success: false });
      expect(rpc).not.toHaveBeenCalled();
    });
  });
});
