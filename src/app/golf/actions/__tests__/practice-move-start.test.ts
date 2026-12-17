import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * PRAC-2 (owner, 3 Dec 2026): Run moves a practice's start before it begins. The event is read through the plan (coach-only), the
 * start and end move together, only the start the coach saw moves, and players are told only when Tell players is on.
 */
type Result = { data: unknown; error: { message: string; code?: string } | null };
const answers = new Map<string, Result[]>();
const next = (table: string): Result => answers.get(table)?.shift() ?? { data: null, error: null };
const updates: Array<{ table: string; values: Record<string, unknown>; where: Array<[string, unknown]> }> = [];
function from(table: string) {
  let pending: { values: Record<string, unknown>; where: Array<[string, unknown]> } | null = null;
  const chain: Record<string, unknown> = {
    select: () => (pending ? Promise.resolve(next(`${table}:update`)) : chain),
    eq: (col: string, v: unknown) => {
      pending?.where.push([col, v]);
      return chain;
    },
    update: (values: Record<string, unknown>) => {
      pending = { values, where: [] };
      updates.push({ table, ...pending });
      return chain;
    },
    maybeSingle: () => Promise.resolve(next(table)),
  };
  return chain;
}
let user: { id: string } | null = { id: 'coach-user' };
const notifyEventUpdate = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, auth: { getUser: async () => ({ data: { user }, error: null }) } }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/cache/safe-update-tag', () => ({ updateTag: vi.fn() }));
vi.mock('@/lib/calendar/rsvp', () => ({ notifyEventUpdate: (...a: unknown[]) => notifyEventUpdate(...a) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { movePracticeStart } from '../practice-schedule';

const set = (table: string, ...r: Result[]) => answers.set(table, r);
const START = '2026-12-03T19:00:00+00:00';
const event = { id: 'e1', team_id: 't1', start_time: START, end_time: '2026-12-03T22:10:00+00:00', all_day: false, status: 'confirmed', cancelled_at: null };
const ready = () => {
  set('golf_practice_plans', { data: { id: 'p1', team_id: 't1' }, error: null }, { data: { event_id: 'e1' }, error: null });
  set('golf_events', { data: event, error: null });
  set('golf_events:update', { data: [{ id: 'e1' }], error: null });
};

beforeEach(() => {
  // Only the clock: a dynamic import (the notifier) waits on real timers.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T18:30:00Z'));
  answers.clear();
  updates.length = 0;
  notifyEventUpdate.mockReset();
  user = { id: 'coach-user' };
});
afterEach(() => vi.useRealTimers());

describe('movePracticeStart', () => {
  it('moves the start and the end together, only from the start the coach saw, and tells no one by default', async () => {
    ready();
    const r = await movePracticeStart({ planId: 'p1', by: 10, from: '2026-12-03T19:00:00.000Z', notify: false });
    expect(r).toEqual({ success: true, start: '2026-12-03T19:10:00.000Z' });
    expect(updates).toHaveLength(1);
    expect(updates[0]!.values).toMatchObject({ start_time: '2026-12-03T19:10:00.000Z', end_time: '2026-12-03T22:20:00.000Z' });
    expect(updates[0]!.where).toEqual([
      ['id', 'e1'],
      ['team_id', 't1'],
      ['start_time', START],
    ]);
    expect(notifyEventUpdate).not.toHaveBeenCalled();
  });

  it('reads Run’s start as the plan’s own time when it has one (O-2), and moves the event by the same amount', async () => {
    set('golf_practice_plans', { data: { id: 'p1', team_id: 't1' }, error: null }, { data: { event_id: 'e1', starts_at: '2026-12-03T20:00:00+00:00' }, error: null });
    set('golf_events', { data: event, error: null });
    set('golf_events:update', { data: [{ id: 'e1' }], error: null });
    const r = await movePracticeStart({ planId: 'p1', by: 10, from: '2026-12-03T20:00:00.000Z', notify: false });
    expect(r).toEqual({ success: true, start: '2026-12-03T20:10:00.000Z' });
    expect(updates[0]!.values).toMatchObject({ start_time: '2026-12-03T19:10:00.000Z', end_time: '2026-12-03T22:20:00.000Z' });
  });

  it('tells players only when Tell players is on', async () => {
    ready();
    await movePracticeStart({ planId: 'p1', by: -5, from: START, notify: true });
    expect(notifyEventUpdate).toHaveBeenCalledWith('e1', expect.anything());
  });

  it('says nothing moved when the start changed since Run opened (a second tap, another coach)', async () => {
    ready();
    set('golf_events:update', { data: [], error: null });
    const r = await movePracticeStart({ planId: 'p1', by: 5, from: START, notify: true });
    expect(r).toMatchObject({ success: false, code: 'CH-17021', stale: true });
    expect(notifyEventUpdate).not.toHaveBeenCalled();
    ready();
    const r2 = await movePracticeStart({ planId: 'p1', by: 5, from: '2026-12-03T19:05:00Z', notify: false });
    expect(r2).toMatchObject({ success: false, stale: true });
  });

  it('refuses a step Run does not offer, a start that has passed, and a practice already under way, without a write', async () => {
    ready();
    expect(await movePracticeStart({ planId: 'p1', by: 7, from: START, notify: false })).toMatchObject({ success: false, code: 'CH-17021' });
    vi.setSystemTime(new Date('2026-12-03T18:52:00Z'));
    expect(await movePracticeStart({ planId: 'p1', by: -10, from: START, notify: false })).toMatchObject({ success: false, error: 'That start has already passed.' });
    ready();
    vi.setSystemTime(new Date('2026-12-03T19:01:00Z'));
    expect(await movePracticeStart({ planId: 'p1', by: 5, from: START, notify: false })).toMatchObject({ success: false, error: 'Practice has started. Move the rest of it instead.' });
    expect(updates).toHaveLength(0);
  });

  it('refuses another team’s plan, a cancelled practice and a caller who isn’t signed in, without a write', async () => {
    set('golf_practice_plans', { data: null, error: null });
    expect(await movePracticeStart({ planId: 'p1', by: 5, from: START, notify: false })).toMatchObject({ success: false, error: 'That plan is gone.', code: 'CH-17021' });
    ready();
    set('golf_events', { data: { ...event, status: 'cancelled' }, error: null });
    expect(await movePracticeStart({ planId: 'p1', by: 5, from: START, notify: false })).toMatchObject({ success: false, code: 'CH-17021' });
    user = null;
    expect(await movePracticeStart({ planId: 'p1', by: 5, from: START, notify: false })).toMatchObject({ success: false, code: 'CH-17021' });
    expect(updates).toHaveLength(0);
  });
});
