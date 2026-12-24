import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * O-2 (owner, 17 Dec 2026): "Move the calendar event too" Off gives the plan its own time. The day and times are the team's wall
 * clock, read in the team's zone; golf_practice_plan_set_time is the check that counts; a null start clears it.
 */
type Result = { data: unknown; error: { message: string; code?: string } | null };
let plan: Result = { data: { id: 'p1', team_id: 't1' }, error: null };
let rpcResult: Result = { data: null, error: null };
const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>) => rpcResult);
function from() {
  const chain: Record<string, unknown> = { select: () => chain, eq: () => chain, maybeSingle: () => Promise.resolve(plan) };
  return chain;
}

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc, auth: { getUser: async () => ({ data: { user: { id: 'coach-user' } }, error: null }) } }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/cache/safe-update-tag', () => ({ updateTag: vi.fn() }));
vi.mock('@/lib/golf/practice-publish-core', () => ({ practiceTeamZone: async () => 'America/New_York' }));
const tell = vi.fn(async (..._a: unknown[]) => undefined);
const live = vi.fn(async (..._a: unknown[]): Promise<unknown> => null);
vi.mock('@/lib/golf/practice-time-notice', () => ({ livePlanTime: (...a: unknown[]) => live(...a), tellPlanTimeMoved: (...a: unknown[]) => tell(...a) }));
vi.mock('next/server', () => ({ after: (fn: () => void) => fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { setPracticePlanTime } from '../practice-schedule';

beforeEach(() => {
  plan = { data: { id: 'p1', team_id: 't1' }, error: null };
  rpcResult = { data: null, error: null };
  rpc.mockClear();
  tell.mockClear();
  live.mockReset().mockResolvedValue(null);
});

describe('setPracticePlanTime', () => {
  it('reads the day and times on the team’s clock and writes the plan’s own time', async () => {
    const r = await setPracticePlanTime({ planId: 'p1', date: '2026-12-18', start: '15:00', end: '17:00' });
    expect(r).toEqual({ success: true, start: '2026-12-18T20:00:00.000Z', end: '2026-12-18T22:00:00.000Z' });
    expect(rpc).toHaveBeenCalledWith('golf_practice_plan_set_time', { p_plan_id: 'p1', p_starts_at: '2026-12-18T20:00:00.000Z', p_ends_at: '2026-12-18T22:00:00.000Z' });
  });

  it('clears it so the plan follows its event again', async () => {
    const r = await setPracticePlanTime({ planId: 'p1', clear: true });
    expect(r.success).toBe(true);
    expect(rpc).toHaveBeenCalledWith('golf_practice_plan_set_time', { p_plan_id: 'p1', p_starts_at: null, p_ends_at: null });
  });

  it('refuses an end before the start without asking the database', async () => {
    const r = await setPracticePlanTime({ planId: 'p1', date: '2026-12-18', start: '17:00', end: '15:00' });
    expect(r).toMatchObject({ success: false, error: 'End the plan after it starts.', code: 'CH-17021' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('says what the database refused, and that the feature is not on yet when the function is missing', async () => {
    rpcResult = { data: null, error: { message: 'practice_plan_event_cancelled' } };
    expect(await setPracticePlanTime({ planId: 'p1', date: '2026-12-18', start: '15:00', end: null })).toMatchObject({ success: false, error: 'This practice was cancelled, so its time can’t change.' });
    rpcResult = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    expect(await setPracticePlanTime({ planId: 'p1', date: '2026-12-18', start: '15:00', end: null })).toMatchObject({ success: false, error: 'Couldn’t save the plan’s time. Nothing changed.', unavailable: true });
  });

  it('a plan the coach cannot read is gone, and nothing is written', async () => {
    plan = { data: null, error: null };
    expect(await setPracticePlanTime({ planId: 'p1', clear: true })).toMatchObject({ success: false, error: 'That plan is gone.' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('tells the players of a published plan its new time (PRAC-C1), and nobody when it is cleared, refused or a draft', async () => {
    const was = { planId: 'p1', teamId: 't1', version: 2, start: '2026-12-18T21:00:00Z', end: null };
    const move = { planId: 'p1', date: '2026-12-18', start: '15:00', end: '17:00' };
    await setPracticePlanTime(move);
    expect(tell).not.toHaveBeenCalled();
    live.mockResolvedValue(was);
    await setPracticePlanTime({ planId: 'p1', clear: true });
    expect(tell).not.toHaveBeenCalled();
    await setPracticePlanTime(move);
    expect(tell).toHaveBeenCalledTimes(1);
    expect(tell.mock.calls[0]!.slice(1)).toEqual([was, { start: '2026-12-18T20:00:00.000Z', end: '2026-12-18T22:00:00.000Z' }, 'America/New_York']);
    rpcResult = { data: null, error: { message: 'practice_plan_event_cancelled' } };
    await setPracticePlanTime(move);
    expect(tell).toHaveBeenCalledTimes(1);
  });

  it('a notice that fails leaves the new time saved', async () => {
    live.mockRejectedValue(new Error('timeout'));
    expect(await setPracticePlanTime({ planId: 'p1', date: '2026-12-18', start: '15:00', end: null })).toMatchObject({ success: true });
  });
});
