import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';

/** RULES R2 (practice audit, 1 Dec 2026): New plan makes the practice and its plan together, or nothing. */
const createGolfEvent = vi.fn();
const deleteGolfEvent = vi.fn();
const updateGolfEvent = vi.fn();
const savePracticePlan = vi.fn();
const sendEventInvitations = vi.fn();
const logServerError = vi.fn();
/** golf_events by id, and golf_practice_plans by event id: what the action reads before and after. */
let events: Record<string, { id: string; all_day?: boolean; start_time?: string; end_time?: string; updated_at?: string }> = {};
let plans: Record<string, { id: string }> = {};

const table = (name: string) => {
  let id = '';
  const q = {
    select: () => q,
    eq: (_c: string, v: string) => {
      id = v;
      return q;
    },
    maybeSingle: async () => ({ data: name === 'golf_events' ? (events[id] ?? null) : (plans[id] ?? null), error: null }),
  };
  return q;
};

vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from: table }) }));
vi.mock('@/lib/golf/practice-db', () => ({ practiceTables: () => ({ from: table }) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: (...a: unknown[]) => logServerError(...a), logServerEvent: vi.fn() }));
vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('../calendar-events', () => ({
  createGolfEvent: (...a: unknown[]) => createGolfEvent(...a),
  deleteGolfEvent: (...a: unknown[]) => deleteGolfEvent(...a),
  updateGolfEvent: (...a: unknown[]) => updateGolfEvent(...a),
}));
vi.mock('../practice-plans', () => ({ savePracticePlan: (...a: unknown[]) => savePracticePlan(...a) }));
vi.mock('@/lib/calendar/rsvp', () => ({ sendEventInvitations: (...a: unknown[]) => sendEventInvitations(...a) }));

import { createPracticePlan } from '../practice-create';

const body: PlanBodyV2 = { v: 2, focus: '', notes: '', place: '', arrivalBufferMin: 15, bring: [], players: ['p1', 'p2'], groups: [], variants: { main: { blocks: [{ id: 'b1', kind: 'team', title: 'Warm-up', len: 15, coach: null, note: '', place: '', drill: null }] }, rain: null } };
const REQ = '11111111-1111-4111-8111-111111111111';
const practice = { title: 'Practice', eventType: 'practice' as const, startDate: '2026-12-02', startTime: '15:00', endTime: '17:00', allDay: false, requiresRsvp: false, attendeeIds: ['p1'] };
const fresh = () => ({ on: { practice, requestId: REQ }, title: 'Class-day 75', body, roster: ['p1', 'p2'] });

beforeEach(() => {
  vi.clearAllMocks();
  events = {};
  plans = {};
  createGolfEvent.mockImplementation(async (input: { requestId: string }) => {
    events[input.requestId] = { id: input.requestId };
    return { success: true, data: { eventId: input.requestId } };
  });
  deleteGolfEvent.mockImplementation(async (id: string) => {
    delete events[id];
    return { success: true };
  });
  savePracticePlan.mockResolvedValue({ success: true, planId: 'plan-1', version: 1 });
  sendEventInvitations.mockResolvedValue(undefined);
  updateGolfEvent.mockResolvedValue({ success: true });
});

describe('createPracticePlan, a new practice', () => {
  it('makes the practice with nobody on it, saves the plan on it, then puts the roster on it', async () => {
    const res = await createPracticePlan(fresh());
    expect(res).toEqual({ success: true, planId: 'plan-1', eventId: REQ });
    const made = createGolfEvent.mock.calls[0]![0] as Record<string, unknown>;
    expect(made).toMatchObject({ title: 'Practice', requestId: REQ, requiresRsvp: false });
    expect(made).not.toHaveProperty('attendeeIds');
    expect(savePracticePlan).toHaveBeenCalledWith(expect.objectContaining({ eventId: REQ, expectedVersion: null, title: 'Class-day 75' }));
    expect(sendEventInvitations).toHaveBeenCalledWith(REQ, ['p1', 'p2'], expect.anything(), expect.objectContaining({ deferNotices: expect.any(Function) }));
    expect(createGolfEvent.mock.invocationCallOrder[0]).toBeLessThan(savePracticePlan.mock.invocationCallOrder[0]!);
    expect(savePracticePlan.mock.invocationCallOrder[0]).toBeLessThan(sendEventInvitations.mock.invocationCallOrder[0]!);
  });

  it('a plan that fails removes the practice it made, so no empty practice is left on the calendar', async () => {
    savePracticePlan.mockResolvedValue({ success: false, error: 'That plan couldn’t be saved.', code: 'CH-17001' });
    const res = await createPracticePlan(fresh());
    expect(res).toMatchObject({ success: false, error: 'That plan couldn’t be saved.' });
    expect(deleteGolfEvent).toHaveBeenCalledWith(REQ, { hard: true });
    expect(events[REQ]).toBeUndefined();
    expect(sendEventInvitations).not.toHaveBeenCalled();
  });

  it('a save that throws is rolled back the same way', async () => {
    savePracticePlan.mockRejectedValue(new Error('socket hang up'));
    const res = await createPracticePlan(fresh());
    expect(res.success).toBe(false);
    expect(deleteGolfEvent).toHaveBeenCalledWith(REQ, { hard: true });
  });

  it('a rollback that fails is logged as an error with the practice’s id', async () => {
    savePracticePlan.mockResolvedValue({ success: false, error: 'no' });
    deleteGolfEvent.mockResolvedValue({ success: false, error: 'refused' });
    await createPracticePlan(fresh());
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining(REQ), expect.objectContaining({ action: 'practice.create.rollback' }), 'error');
  });

  it('a calendar that refuses the practice saves no plan and removes nothing', async () => {
    createGolfEvent.mockResolvedValue({ success: false, error: 'End time must be after the start time.' });
    const res = await createPracticePlan(fresh());
    expect(res).toEqual({ success: false, error: 'End time must be after the start time.' });
    expect(savePracticePlan).not.toHaveBeenCalled();
    expect(deleteGolfEvent).not.toHaveBeenCalled();
  });

  it('a repeat of a create that landed answers with its plan, and makes or removes nothing', async () => {
    events[REQ] = { id: REQ };
    plans[REQ] = { id: 'plan-first' };
    const res = await createPracticePlan(fresh());
    expect(res).toEqual({ success: true, planId: 'plan-first', eventId: REQ });
    expect(createGolfEvent).not.toHaveBeenCalled();
    expect(savePracticePlan).not.toHaveBeenCalled();
    expect(deleteGolfEvent).not.toHaveBeenCalled();
  });

  it('a repeat that finds its practice without a plan plans it, and never removes it on failure', async () => {
    events[REQ] = { id: REQ };
    savePracticePlan.mockResolvedValueOnce({ success: false, error: 'no' });
    expect((await createPracticePlan(fresh())).success).toBe(false);
    expect(deleteGolfEvent).not.toHaveBeenCalled();
    expect(await createPracticePlan(fresh())).toEqual({ success: true, planId: 'plan-1', eventId: REQ });
  });

  it('keeps a practice a twin request planned while this one failed', async () => {
    savePracticePlan.mockImplementation(async () => {
      plans[REQ] = { id: 'plan-twin' };
      return { success: false, error: 'stale', stale: true };
    });
    expect(await createPracticePlan(fresh())).toEqual({ success: true, planId: 'plan-twin', eventId: REQ });
    expect(deleteGolfEvent).not.toHaveBeenCalled();
  });

  it('invitations that fail leave the practice and plan made, and say so', async () => {
    sendEventInvitations.mockRejectedValue(new Error('roster read failed'));
    const res = await createPracticePlan(fresh());
    expect(res).toMatchObject({ success: true, planId: 'plan-1', invitationsError: expect.stringContaining('isn’t on the practice') });
    expect(deleteGolfEvent).not.toHaveBeenCalled();
  });

  it('refuses a request id that is not a uuid before writing anything', async () => {
    const res = await createPracticePlan({ ...fresh(), on: { practice, requestId: 'nope' } });
    expect(res.success).toBe(false);
    expect(createGolfEvent).not.toHaveBeenCalled();
  });

  it('refuses a plan over the limits before writing anything', async () => {
    const long = { ...body, variants: { main: { blocks: [{ ...body.variants.main.blocks[0]!, len: 400 }] }, rain: null } } as PlanBodyV2;
    const res = await createPracticePlan({ ...fresh(), body: long });
    expect(res.success).toBe(false);
    expect(createGolfEvent).not.toHaveBeenCalled();
  });
});

describe('createPracticePlan, an all-day practice (PRAC-C2)', () => {
  const times = { startDate: '2026-11-19', startTime: '15:00', endTime: '17:00', timezoneOffset: 300 };
  const allDay = () => ({ on: { eventId: 'e1', times }, title: 'Class-day 75', body, roster: [] });
  beforeEach(() => {
    events.e1 = { id: 'e1', all_day: true, start_time: '2026-11-19T00:00:00+00:00', end_time: '2026-11-19T00:00:00+00:00', updated_at: 'v1' };
  });

  it('puts the times on the practice first, against the row it read, then saves the plan', async () => {
    expect(await createPracticePlan(allDay())).toEqual({ success: true, planId: 'plan-1', eventId: 'e1' });
    expect(updateGolfEvent).toHaveBeenCalledWith('e1', { ...times, allDay: false, expectedUpdatedAt: 'v1' });
    expect(updateGolfEvent.mock.invocationCallOrder[0]).toBeLessThan(savePracticePlan.mock.invocationCallOrder[0]!);
  });
  it('makes no plan when the times are refused, and says so', async () => {
    updateGolfEvent.mockResolvedValue({ success: false, error: 'Failed to update event' });
    expect(await createPracticePlan(allDay())).toEqual({ success: false, error: 'The practice’s times didn’t save, so no plan was made. Try again.' });
    expect(savePracticePlan).not.toHaveBeenCalled();
  });
  it('says the times are on when only the plan failed, and a second try goes straight to the plan', async () => {
    savePracticePlan.mockResolvedValueOnce({ success: false, error: 'That plan couldn’t be saved.' });
    const first = await createPracticePlan(allDay());
    expect(first).toMatchObject({ success: false, error: 'The practice has its times now, but the plan wasn’t made. That plan couldn’t be saved.' });
    events.e1 = { ...events.e1!, all_day: false, start_time: '2026-11-19T20:00:00+00:00', end_time: '2026-11-19T22:00:00+00:00' };
    expect(await createPracticePlan(allDay())).toMatchObject({ success: true });
    expect(updateGolfEvent).toHaveBeenCalledTimes(1);
  });
  it('never replaces times another coach gave it meanwhile', async () => {
    events.e1 = { ...events.e1!, all_day: false, start_time: '2026-11-19T13:00:00+00:00', end_time: '2026-11-19T15:00:00+00:00' };
    expect(await createPracticePlan(allDay())).toMatchObject({ success: false, error: expect.stringContaining('other times on the calendar now') });
    expect(updateGolfEvent).not.toHaveBeenCalled();
    expect(savePracticePlan).not.toHaveBeenCalled();
  });
});

describe('createPracticePlan, a practice already on the calendar', () => {
  const existing = (extend?: { startDate: string; startTime: string; endTime: string }) => ({ on: { eventId: 'e1', ...(extend ? { extend } : {}) }, title: 'Practice', body, roster: ['p1'] });

  it('saves the plan on it and never makes, removes or invites', async () => {
    savePracticePlan.mockResolvedValue({ success: false, error: 'no' });
    expect((await createPracticePlan(existing())).success).toBe(false);
    expect(createGolfEvent).not.toHaveBeenCalled();
    expect(deleteGolfEvent).not.toHaveBeenCalled();
    expect(sendEventInvitations).not.toHaveBeenCalled();
  });

  it('R4: extends the practice through the calendar’s update when the coach chose to', async () => {
    const extend = { startDate: '2026-12-02', startTime: '15:00', endTime: '18:15' };
    expect(await createPracticePlan(existing(extend))).toEqual({ success: true, planId: 'plan-1', eventId: 'e1' });
    expect(updateGolfEvent).toHaveBeenCalledWith('e1', extend);
  });

  it('R4: an extend that fails keeps the plan and says the practice still ends at its old time', async () => {
    updateGolfEvent.mockResolvedValue({ success: false, error: 'no' });
    const res = await createPracticePlan(existing({ startDate: '2026-12-02', startTime: '15:00', endTime: '18:15' }));
    expect(res).toMatchObject({ success: true, planId: 'plan-1', extendError: expect.stringContaining('old time') });
  });
});
