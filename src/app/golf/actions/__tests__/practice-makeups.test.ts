import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Practice follow-up actions (RULES F3, F4): each refuses before touching the database when nobody is signed in, when the
 * plan isn't the caller's to read, or when the player or date is wrong; and a make-up that fails to publish is removed.
 */
type Result = { data: unknown; error: { message: string; code?: string } | null };
const answers = new Map<string, Result[]>();
const calls: Array<{ table: string; op: string }> = [];
const next = (table: string): Result => answers.get(table)?.shift() ?? { data: null, error: null };
let user: { id: string } | null = { id: 'u1' };

function from(table: string) {
  let op = 'select';
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    limit: () => chain,
    order: () => chain,
    delete: () => ((op = 'delete'), chain),
    maybeSingle: () => (calls.push({ table, op }), Promise.resolve(next(table))),
    then: (ok: (r: Result) => unknown, bad: (e: unknown) => unknown) => (calls.push({ table, op }), Promise.resolve(next(table)).then(ok, bad)),
  };
  return chain;
}
const rpc = vi.fn();
const fanOut = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc: (...a: unknown[]) => rpc(...a), auth: { getUser: async () => ({ data: { user }, error: null }) } }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/golf/practice-fanout', () => ({ fanOutPracticePlan: (...a: unknown[]) => fanOut(...a) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/server', () => ({ after: (fn: () => void) => fn() }));

import { completePracticeMakeup, createPracticeMakeup, setOwnWorkDone } from '../practice-makeups';

const set = (table: string, ...r: Result[]) => answers.set(table, r);
const liveBody = { v: 2, focus: '', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players: ['p1', 'p2'], groups: [], variants: { main: { blocks: [{ id: 'w', kind: 'team', title: 'Warm-up', len: 20, coach: null, note: '', place: 'Range', drill: null }] }, rain: null } };
const published = { id: 'pl', team_id: 't1', kind: 'event', status: 'published', title: 'Tuesday', published_version: 3 };
const farDue = () => new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

beforeEach(() => {
  answers.clear();
  calls.length = 0;
  rpc.mockReset();
  fanOut.mockReset();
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

describe('createPracticeMakeup', () => {
  it('refuses when nobody is signed in, before any read', async () => {
    user = null;
    const r = await createPracticeMakeup({ sourcePlanId: 'pl', playerId: 'p1', dueOn: farDue() });
    expect(r.success).toBe(false);
    expect(calls).toEqual([]);
  });

  it('refuses a plan the caller can’t read (not a coach of its team)', async () => {
    set('golf_practice_plans', { data: null, error: null });
    const r = await createPracticeMakeup({ sourcePlanId: 'pl', playerId: 'p1', dueOn: farDue() });
    expect(r).toMatchObject({ success: false, code: 'CH-17001' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a plan that is not published', async () => {
    set('golf_practice_plans', { data: { ...published, status: 'draft', published_version: null }, error: null });
    expect(await createPracticeMakeup({ sourcePlanId: 'pl', playerId: 'p1', dueOn: farDue() })).toMatchObject({ success: false, error: 'Publish the plan first.' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a due date in the past, and a malformed one', async () => {
    set('golf_practice_plans', { data: published, error: null });
    expect((await createPracticeMakeup({ sourcePlanId: 'pl', playerId: 'p1', dueOn: '2020-01-01' })).success).toBe(false);
    expect((await createPracticeMakeup({ sourcePlanId: 'pl', playerId: 'p1', dueOn: 'Friday' })).success).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a player who is not on the plan', async () => {
    set('golf_practice_plans', { data: published, error: null });
    set('golf_practice_plan_versions', { data: { body: liveBody }, error: null });
    set('golf_practice_plan_lines', { data: [], error: null });
    expect(await createPracticeMakeup({ sourcePlanId: 'pl', playerId: 'stranger', dueOn: farDue() })).toMatchObject({ success: false, error: 'That player isn’t on this plan.' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('creates, publishes and tells only the one player, linking to their Practice', async () => {
    set('golf_practice_plans', { data: published, error: null });
    set('golf_practice_plan_versions', { data: { body: liveBody }, error: null });
    set('golf_practice_plan_lines', { data: [], error: null });
    rpc.mockResolvedValueOnce({ data: 'mk1', error: null }).mockResolvedValueOnce({ data: [{ published_version: 1, recipients: [{ user_id: 'u-p1' }] }], error: null });
    const r = await createPracticeMakeup({ sourcePlanId: 'pl', playerId: 'p1', dueOn: farDue() });
    expect(r).toMatchObject({ success: true, planId: 'mk1' });
    const [, createArgs] = rpc.mock.calls[0]!;
    expect((createArgs as { p_body: { players: string[] } }).p_body.players).toEqual(['p1']);
    expect(rpc.mock.calls[1]![0]).toBe('golf_practice_plan_publish');
    expect(fanOut).toHaveBeenCalledWith('mk1', 1, 'published', [expect.objectContaining({ userIds: ['u-p1'] })], { url: '/golf/dashboard/practice' });
  });

  it('removes the make-up when publishing it fails, and tells nobody', async () => {
    set('golf_practice_plans', { data: published, error: null }, { data: null, error: null });
    set('golf_practice_plan_versions', { data: { body: liveBody }, error: null });
    set('golf_practice_plan_lines', { data: [], error: null });
    rpc.mockResolvedValueOnce({ data: 'mk1', error: null }).mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    const r = await createPracticeMakeup({ sourcePlanId: 'pl', playerId: 'p1', dueOn: farDue() });
    expect(r.success).toBe(false);
    expect(calls).toContainEqual({ table: 'golf_practice_plans', op: 'delete' });
    expect(fanOut).not.toHaveBeenCalled();
  });
});

describe('completePracticeMakeup', () => {
  it('refuses when nobody is signed in', async () => {
    user = null;
    expect((await completePracticeMakeup({ planId: 'mk1', done: true })).success).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('says so when the make-up is not the caller’s', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'practice_plan_forbidden', code: '42501' } });
    expect(await completePracticeMakeup({ planId: 'mk1', done: true })).toMatchObject({ success: false, error: 'You can’t mark this make-up.' });
  });

  it('marks it done', async () => {
    rpc.mockResolvedValue({ data: '2026-12-01T20:00:00Z', error: null });
    expect(await completePracticeMakeup({ planId: 'mk1', done: true })).toMatchObject({ success: true, completedAt: '2026-12-01T20:00:00Z' });
    expect(rpc).toHaveBeenCalledWith('golf_practice_makeup_complete', { p_plan_id: 'mk1', p_done: true });
  });
});

describe('a tick kept on a phone', () => {
  it.each([
    ['another person is signed in', { id: 'u2' }],
    ['nobody is signed in', null],
  ])('is not saved when %s: it is still the player’s to send', async (_when, signedIn) => {
    user = signedIn;
    await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true, writerId: 'u1' })).resolves.toMatchObject({ success: false, notWriter: true });
    await expect(completePracticeMakeup({ planId: 'mk', done: true, writerId: 'u1' })).resolves.toMatchObject({ success: false, notWriter: true });
    expect(calls).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('is saved for the person who marked it', async () => {
    rpc.mockResolvedValue({ data: '2026-12-22T15:00:00Z', error: null });
    await expect(completePracticeMakeup({ planId: 'mk', done: true, writerId: 'u1' })).resolves.toMatchObject({ success: true });
  });

  it('tells a failure that may pass from a refusal', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '57014', message: 'statement timeout' } });
    await expect(completePracticeMakeup({ planId: 'mk', done: true })).resolves.toMatchObject({ success: false, retry: true });
    set('golf_players', { data: null, error: { message: 'timeout' } });
    await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', done: true })).resolves.toMatchObject({ success: false, retry: true });
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'practice_plan_forbidden' } });
    const refused = await completePracticeMakeup({ planId: 'mk', done: true });
    expect(refused).toMatchObject({ success: false, error: 'You can’t mark this make-up.' });
    expect(refused).not.toHaveProperty('retry');
  });

  it('says who has to be signed in, in words the person holding the phone can act on', async () => {
    user = { id: 'u2' };
    await expect(completePracticeMakeup({ planId: 'mk', done: true, writerId: 'u1' })).resolves.toMatchObject({ error: 'Someone else is signed in now. Reload the page to go on.' });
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
    const makeups = (rows: Result) =>
      rpc.mockImplementation((fn: string) => Promise.resolve(fn === 'golf_practice_my_makeups' ? rows : { data: null, error: null }));
    const wrote = () => rpc.mock.calls.filter(([fn]) => fn !== 'golf_practice_my_makeups').map(([fn]) => fn as string);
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
      set('golf_players', { data: { id: 'p1' }, error: null });
      set('golf_team_members', { data: null, error: { message: 'timeout' } });
      await expect(completePracticeMakeup({ planId: 'mk', ...off })).resolves.toMatchObject({ success: false, retry: true });
      set('golf_players', { data: { id: 'p1' }, error: null });
      set('golf_team_members', { data: [{ team_id: 't1' }], error: null });
      makeups({ data: null, error: { message: 'timeout' } });
      await expect(completePracticeMakeup({ planId: 'mk', ...off })).resolves.toMatchObject({ success: false, retry: true });
      expect(wrote()).toEqual([]);
    });

    it('never undoes a make-up marked done since, and takes off one marked before', async () => {
      const member = () => {
        set('golf_players', { data: { id: 'p1' }, error: null });
        set('golf_team_members', { data: [{ team_id: 't1' }], error: null });
      };
      member();
      makeups({ data: [{ plan_id: 'other', completed_at: null }, { plan_id: 'mk', completed_at: '2026-12-22T15:30:00Z' }], error: null });
      await expect(completePracticeMakeup({ planId: 'mk', ...off })).resolves.toMatchObject({ success: false, error: 'This was marked done since, so it stays done.' });
      expect(wrote()).toEqual([]);
      member();
      makeups({ data: [{ plan_id: 'mk', completed_at: '2026-12-22T14:30:00Z' }], error: null });
      await expect(completePracticeMakeup({ planId: 'mk', ...off })).resolves.toMatchObject({ success: true });
      expect(wrote()).toEqual(['golf_practice_makeup_complete']);
    });

    it('a tap made now, or a kept done, reads nothing first', async () => {
      await completePracticeMakeup({ planId: 'mk', done: false, writerId: 'u1' });
      await completePracticeMakeup({ planId: 'mk', ...off, done: true });
      expect(calls).toEqual([]);
      expect(wrote()).toHaveLength(2);
    });

    it('is refused when its time isn’t one', async () => {
      await expect(completePracticeMakeup({ planId: 'mk', ...off, keptAt: Number.NaN })).resolves.toMatchObject({ success: false });
      await expect(setOwnWorkDone({ planId: 'pl', blockId: 'o', ...off, sentAt: Number.NaN })).resolves.toMatchObject({ success: false });
      expect(rpc).not.toHaveBeenCalled();
    });
  });
});
