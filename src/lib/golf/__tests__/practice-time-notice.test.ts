import { beforeEach, describe, expect, it, vi } from 'vitest';

/** PRAC-C1: a plan's own time moved with the calendar switch off told nobody. */
const fan = vi.fn();
vi.mock('server-only', () => ({}));
vi.mock('@/lib/golf/practice-fanout', () => ({ fanOutPracticePlan: (...a: unknown[]) => fan(...a) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));

import { livePlanTime, tellPlanTimeMoved, timeMovedLine } from '../practice-time-notice';

const ZONE = 'America/New_York';
let rows: Record<string, unknown>;
const from = (table: string) => {
  const res = { data: rows[table] ?? null, error: null };
  const chain: Record<string, unknown> = { select: () => chain, eq: () => chain, in: () => chain, maybeSingle: () => Promise.resolve(res), then: (done: (v: unknown) => unknown) => Promise.resolve(res).then(done) };
  return chain;
};
const sb = { from } as never;
const was = { planId: 'plan-1', teamId: 't1', version: 3, start: '2026-11-05T20:00:00Z', end: '2026-11-05T22:00:00Z' };

beforeEach(() => {
  fan.mockReset();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-04T12:00:00Z') });
  rows = {
    golf_practice_plans: { team_id: 't1', status: 'published', published_version: 3, event_id: 'e1' },
    golf_events: { start_time: '2026-11-05T20:00:00Z', end_time: '2026-11-05T22:00:00Z' },
    golf_practice_plan_versions: { body: { v: 2, players: ['p1', 'left'], groups: [], blocks: [], bring: [], focus: '', notes: '', place: '', arrivalBufferMin: 0, variant: 'main' } },
    golf_team_members: [{ player_id: 'p1' }, { player_id: 'p9' }],
    golf_players: [{ user_id: 'u1' }],
  };
  return () => vi.useRealTimers();
});

describe('a plan’s own time moved', () => {
  it('reads the time players see: the event’s, until the plan has its own', async () => {
    expect(await livePlanTime(sb, 'plan-1')).toEqual({ ...was });
    rows.golf_practice_plans = { ...(rows.golf_practice_plans as object), starts_at: '2026-11-05T21:00:00Z', ends_at: null };
    expect(await livePlanTime(sb, 'plan-1')).toMatchObject({ start: '2026-11-05T21:00:00Z', end: null });
    rows.golf_practice_plans = { team_id: 't1', status: 'draft', published_version: null, event_id: 'e1' };
    expect(await livePlanTime(sb, 'plan-1')).toBeNull();
  });

  it('says the one thing that moved', () => {
    expect(timeMovedLine(was, { start: '2026-11-05T19:30:00Z', end: was.end }, ZONE)).toBe('Now starts at 2:30 PM, not 3:00 PM');
    expect(timeMovedLine(was, { start: '2026-11-06T20:00:00Z', end: null }, ZONE)).toBe('Now Friday, Nov 6, 3:00 PM');
    expect(timeMovedLine(was, { start: was.start, end: '2026-11-05T22:30:00Z' }, ZONE)).toBe('Now ends at 5:30 PM');
    expect(timeMovedLine(was, { start: '2026-11-05T20:00:00.000Z', end: '2026-11-05T22:00:00.000Z' }, ZONE)).toBeNull();
  });

  it('tells the plan’s players once', async () => {
    await tellPlanTimeMoved(sb, was, { start: '2026-11-05T19:30:00Z', end: was.end }, ZONE);
    expect(fan).toHaveBeenCalledTimes(1);
    expect(fan).toHaveBeenCalledWith('plan-1', 3, 'updated', [{ userIds: ['u1'], title: 'Thursday’s plan changed', body: 'Now starts at 2:30 PM, not 3:00 PM' }]);
  });

  it('tells nobody when nothing moved, or the new start has passed', async () => {
    await tellPlanTimeMoved(sb, was, was, ZONE);
    await tellPlanTimeMoved(sb, was, { start: '2026-11-04T10:00:00Z', end: null }, ZONE);
    expect(fan).not.toHaveBeenCalled();
  });
});
