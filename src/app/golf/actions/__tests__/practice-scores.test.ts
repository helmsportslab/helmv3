import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Practice F5 actions: a caller who isn't signed in sends nothing, input that isn't whole sends nothing, the record function's
 * refusals come back in words, and a delete or format change that touched no row is never a quiet success.
 */
type Result = { data: unknown; error: { message: string; code?: string } | null };
let user: { id: string } | null = { id: 'u1' };
let tableAnswer: Result = { data: null, error: null };
const writes: Array<{ table: string; op: string; payload?: unknown; eq: Array<[string, unknown]> }> = [];
const rpc = vi.fn();

function from(table: string) {
  const w = { table, op: 'select', payload: undefined as unknown, eq: [] as Array<[string, unknown]> };
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: (k: string, v: unknown) => (w.eq.push([k, v]), chain),
    update: (p: unknown) => ((w.op = 'update'), (w.payload = p), chain),
    delete: () => ((w.op = 'delete'), chain),
    then: (ok: (r: Result) => unknown, bad: (e: unknown) => unknown) => (writes.push(w), Promise.resolve(tableAnswer).then(ok, bad)),
  };
  return chain;
}

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc: (...a: unknown[]) => rpc(...a), auth: { getUser: async () => ({ data: { user }, error: null }) } }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));

import { clearDrillScore, recordDrillScore, setDrillScoreFormat } from '../practice-scores';

const PLAN = '11111111-1111-4111-8111-111111111111';
const DRILL = '22222222-2222-4222-8222-222222222222';
const PLAYER = '33333333-3333-4333-8333-333333333333';
const TEAM = '44444444-4444-4444-8444-444444444444';
const score = (over: Partial<{ planId: string; blockId: string; drillId: string; playerId: string; value: number; writerId: string }> = {}) => ({ planId: PLAN, blockId: 'b-1', drillId: DRILL, playerId: PLAYER, value: 7, ...over });

beforeEach(() => {
  user = { id: 'u1' };
  tableAnswer = { data: null, error: null };
  writes.length = 0;
  rpc.mockReset().mockResolvedValue({ data: 'r1', error: null });
});

describe('recordDrillScore', () => {
  it('sends the score to the record function, which decides who may enter it', async () => {
    await expect(recordDrillScore(score())).resolves.toEqual({ success: true, id: 'r1' });
    expect(rpc).toHaveBeenCalledWith('golf_practice_drill_result_record', { p_plan: PLAN, p_block: 'b-1', p_drill: DRILL, p_player: PLAYER, p_value: 7 });
  });
  it('sends nothing for a caller who is not signed in', async () => {
    user = null;
    await expect(recordDrillScore(score())).resolves.toMatchObject({ success: false, error: 'Not signed in.' });
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each([
    ['another person is signed in', { id: 'u2' }],
    ['nobody is signed in', null],
  ])('a score kept on a phone is not saved when %s: it is still its writer’s to send', async (_when, signedIn) => {
    user = signedIn;
    await expect(recordDrillScore(score({ writerId: 'u1' }))).resolves.toMatchObject({ success: false, notWriter: true });
    expect(rpc).not.toHaveBeenCalled();
    user = { id: 'u1' };
    await expect(recordDrillScore(score({ writerId: 'u1' }))).resolves.toEqual({ success: true, id: 'r1' });
  });
  it('sends nothing for ids or a value that are not whole', async () => {
    for (const bad of [score({ planId: 'nope' }), score({ drillId: '' }), score({ playerId: 'x' }), score({ blockId: '' }), score({ blockId: 'a b' }), score({ value: 7.5 }), score({ value: Number.NaN })]) {
      const r = await recordDrillScore(bad);
      expect(r.success).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it('says each refusal in words: another player, a coach-entered score, a value out of range', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'practice_score_forbidden' } });
    await expect(recordDrillScore(score())).resolves.toMatchObject({ success: false, error: 'You can only enter your own score.', code: 'CH-17112' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'practice_score_coach_entered' } });
    await expect(recordDrillScore(score())).resolves.toMatchObject({ success: false, error: 'Your coach already entered this score.' });
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001', message: 'practice_score_value' } });
    await expect(recordDrillScore(score())).resolves.toMatchObject({ success: false, error: 'That score is outside the drill’s range.' });
  });
  it('a score kept on a phone never overwrites one entered after it was kept (PRAC-5)', async () => {
    const keptAt = Date.parse('2026-12-08T15:00:00Z');
    tableAnswer = { data: [{ entered_at: '2026-12-08T15:05:00Z' }], error: null };
    await expect(recordDrillScore({ ...score(), keptAt })).resolves.toMatchObject({ success: false, error: 'A newer score was saved for this player.', code: 'CH-17112' });
    expect(rpc).not.toHaveBeenCalled();
    expect(writes[0]).toMatchObject({ table: 'golf_practice_drill_results', eq: [['plan_id', PLAN], ['block_id', 'b-1'], ['drill_id', DRILL], ['player_id', PLAYER]] });
  });
  it('a kept score that already landed, whose answer was lost, is answered as saved and not sent again', async () => {
    const kept = { ...score({ writerId: 'u1' }), keptAt: Date.parse('2026-12-08T15:00:00Z') };
    const saved = { id: 'r9', entered_at: '2026-12-08T15:00:02Z', value: 7, entered_by: 'u1' };
    tableAnswer = { data: [saved], error: null };
    await expect(recordDrillScore(kept)).resolves.toEqual({ success: true, id: 'r9' });
    for (const other of [{ ...saved, value: 6 }, { ...saved, entered_by: 'u2' }]) {
      tableAnswer = { data: [other], error: null };
      await expect(recordDrillScore(kept)).resolves.toMatchObject({ success: false, error: 'A newer score was saved for this player.' });
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it('a kept score older than nothing saved, or newer than the saved one, is sent', async () => {
    const keptAt = Date.parse('2026-12-08T15:00:00Z');
    tableAnswer = { data: [], error: null };
    await expect(recordDrillScore({ ...score(), keptAt })).resolves.toEqual({ success: true, id: 'r1' });
    tableAnswer = { data: [{ entered_at: '2026-12-08T14:55:00Z' }], error: null };
    await expect(recordDrillScore({ ...score(), keptAt })).resolves.toEqual({ success: true, id: 'r1' });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith('golf_practice_drill_result_record', { p_plan: PLAN, p_block: 'b-1', p_drill: DRILL, p_player: PLAYER, p_value: 7 });
  });
  it('reads a kept time on the server clock, so a phone with a slow clock still sends a newer edit', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse('2026-12-08T15:10:00Z'));
    try {
      // Saved at 15:00 server time; edited offline at 15:01 on a phone five minutes slow (it read 14:56), sent at 15:10.
      tableAnswer = { data: [{ entered_at: '2026-12-08T15:00:00Z' }], error: null };
      const slow = 5 * 60_000;
      const keptAt = Date.parse('2026-12-08T15:01:00Z') - slow;
      await expect(recordDrillScore({ ...score(), keptAt, sentAt: Date.now() - slow })).resolves.toEqual({ success: true, id: 'r1' });
      // The same phone's edit from before the save is still refused.
      await expect(recordDrillScore({ ...score(), keptAt: Date.parse('2026-12-08T14:59:00Z') - slow, sentAt: Date.now() - slow })).resolves.toMatchObject({ success: false, error: 'A newer score was saved for this player.' });
      await expect(recordDrillScore({ ...score(), keptAt, sentAt: Number.NaN })).resolves.toMatchObject({ success: false, code: 'CH-17112' });
      expect(rpc).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
  it('a save typed now reads nothing first, and a keptAt that is not a time sends nothing', async () => {
    await recordDrillScore(score());
    expect(writes).toHaveLength(0);
    await expect(recordDrillScore({ ...score(), keptAt: Number.NaN })).resolves.toMatchObject({ success: false });
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('waits when the saved score can’t be read, rather than save over one it couldn’t see', async () => {
    tableAnswer = { data: null, error: { message: 'timeout' } };
    const r = await recordDrillScore({ ...score(), keptAt: Date.parse('2026-12-08T15:00:00Z') });
    // CH-17006 is the code a phone keeps the score for and sends again on.
    expect(r).toMatchObject({ success: false, code: 'CH-17006', error: 'Couldn’t save the score. Try again.' });
    expect(rpc).not.toHaveBeenCalled();
  });
  it('says who has to be signed in, in words the person holding the phone can act on', async () => {
    user = { id: 'u2' };
    await expect(recordDrillScore(score({ writerId: 'u1' }))).resolves.toMatchObject({ error: 'Someone else is signed in now. Reload the page to go on.' });
    user = null;
    await expect(recordDrillScore(score({ writerId: 'u1' }))).resolves.toMatchObject({ error: 'Not signed in.', notWriter: true });
  });
  describe('a kept score whose drill is scored differently now', () => {
    const kept = { ...score(), keptAt: Date.parse('2026-12-08T15:00:00Z'), format: { type: 'makes' as const, attempts: 10 } };
    const live = (answer: Result) => {
      tableAnswer = { data: [], error: null };
      rpc.mockImplementation((fn: string) => Promise.resolve(fn === 'golf_practice_plan_scored_drills' ? answer : { data: 'r1', error: null }));
    };
    const row = (score_format: unknown, over: object = {}) => ({ team_id: TEAM, block_id: 'b-1', drill_id: DRILL, name: 'Ladder', score_format, scoring: null, ...over });
    const recorded = () => rpc.mock.calls.filter(([fn]) => fn === 'golf_practice_drill_result_record').length;
    it.each([
      ['out of another number', { type: 'makes', attempts: 20 }],
      ['as points', { type: 'points' }],
      ['not at all', null],
    ])('%s: is refused, never saved as something it wasn’t', async (_now, format) => {
      live({ data: [row(format)], error: null });
      await expect(recordDrillScore(kept)).resolves.toMatchObject({ success: false, code: 'CH-17112', error: 'The drill is scored differently now. Enter it again.' });
      expect(recorded()).toBe(0);
    });
    it('is saved when the scoring is the same, or the drill isn’t listed (the record function decides)', async () => {
      live({ data: [row({ type: 'makes', attempts: 10, best: '9' })], error: null });
      await expect(recordDrillScore(kept)).resolves.toEqual({ success: true, id: 'r1' });
      live({ data: [row({ type: 'points' }, { block_id: 'b-2' })], error: null });
      await expect(recordDrillScore(kept)).resolves.toEqual({ success: true, id: 'r1' });
    });
    it('waits when the scoring can’t be read', async () => {
      live({ data: null, error: { message: 'timeout' } });
      await expect(recordDrillScore(kept)).resolves.toMatchObject({ success: false, code: 'CH-17006' });
      expect(recorded()).toBe(0);
    });
    it('one kept by an older app, with no scoring written down, is sent as before', async () => {
      live({ data: [row({ type: 'points' })], error: null });
      await expect(recordDrillScore({ ...score(), keptAt: kept.keptAt })).resolves.toEqual({ success: true, id: 'r1' });
      expect(rpc).toHaveBeenCalledTimes(1);
    });
  });
  it('marks a database without scoring as unavailable', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    await expect(recordDrillScore(score())).resolves.toMatchObject({ success: false, unavailable: true, code: 'CH-17006' });
  });
});

describe('clearDrillScore', () => {
  it('a delete that removed nothing (not a coach of the team, or gone) says so', async () => {
    tableAnswer = { data: [], error: null };
    await expect(clearDrillScore({ resultId: PLAN })).resolves.toMatchObject({ success: false, code: 'CH-17006' });
    tableAnswer = { data: [{ id: PLAN }], error: null };
    await expect(clearDrillScore({ resultId: PLAN })).resolves.toEqual({ success: true });
    expect(writes.at(-1)).toMatchObject({ table: 'golf_practice_drill_results', op: 'delete', eq: [['id', PLAN]] });
  });
  it('sends nothing when not signed in', async () => {
    user = null;
    await expect(clearDrillScore({ resultId: PLAN })).resolves.toMatchObject({ success: false, error: 'Not signed in.' });
    expect(writes).toHaveLength(0);
  });
});

describe('setDrillScoreFormat', () => {
  it('writes the stored shape on the team’s drill, blank best note left off', async () => {
    tableAnswer = { data: [{ id: DRILL }], error: null };
    await expect(setDrillScoreFormat({ teamId: TEAM, drillId: DRILL, format: { type: 'makes', attempts: 10, best: ' ' } })).resolves.toEqual({ success: true });
    expect(writes.at(-1)).toMatchObject({ table: 'golf_team_drills', op: 'update', payload: { score_format: { type: 'makes', attempts: 10 }, updated_by: 'u1' }, eq: [['id', DRILL], ['team_id', TEAM]] });
  });
  it('null makes the drill unscored', async () => {
    tableAnswer = { data: [{ id: DRILL }], error: null };
    await setDrillScoreFormat({ teamId: TEAM, drillId: DRILL, format: null });
    expect(writes.at(-1)?.payload).toMatchObject({ score_format: null });
  });
  it('refuses a bad format before it is sent', async () => {
    await expect(setDrillScoreFormat({ teamId: TEAM, drillId: DRILL, format: { type: 'makes', attempts: 0 } })).resolves.toMatchObject({ success: false, error: 'Attempts are 1 to 100.' });
    await expect(setDrillScoreFormat({ teamId: TEAM, drillId: DRILL, format: { type: 'time' } as never })).resolves.toMatchObject({ success: false, error: 'Pick makes or points.' });
    expect(writes).toHaveLength(0);
  });
  it('a change that touched no row (another team’s drill) is not a success', async () => {
    tableAnswer = { data: [], error: null };
    await expect(setDrillScoreFormat({ teamId: TEAM, drillId: DRILL, format: { type: 'points' } })).resolves.toMatchObject({ success: false, code: 'CH-17006' });
  });
});
