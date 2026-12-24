import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { NewPlanSheet } from '../NewPlanSheet';

/**
 * New plan (RULES R1 to R5, 1 Dec 2026). It replaced Q7's two calls (createGolfEvent, then savePracticePlan, which left an empty
 * practice when the plan failed): Create is one call, createPracticePlan, that makes the practice and plan together or nothing.
 *   R1: the next practice with no plan is picked; "A new practice" sits behind Change.
 *   R3: the sheet opens on Repeat when the team has a past plan.
 *   R4: a new practice's end follows the source's length; a practice already on the calendar says when the plan runs over.
 *   R5: the plan is titled from its source; the practice stays "Practice".
 */
const push = vi.fn();
const refresh = vi.fn();
const create = vi.fn();
const copy = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ copyPlanBody: (...a: unknown[]) => copy(...a) }));
vi.mock('@/app/golf/actions/practice-create', () => ({ createPracticePlan: (...a: unknown[]) => create(...a) }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});
const pastBody: PlanBodyV2 = {
  v: 2,
  focus: '',
  notes: '',
  place: 'Old range',
  arrivalBufferMin: 15,
  bring: [],
  players: ['r1', 'gone'],
  groups: [],
  variants: { main: { blocks: [{ id: 'b1', kind: 'team', title: 'Warm-up', len: 195, coach: null, note: '', place: '', drill: null }] }, rain: null },
};
beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  create.mockReset().mockResolvedValue({ success: true, planId: 'p9', eventId: 'ev-new' });
  copy.mockReset().mockResolvedValue({ success: true, body: pastBody });
});

// Thursday 12 Nov 2026, 10 AM in New York: the next weekday is Friday the 13th.
const NOW = new Date('2026-11-12T15:00:00Z');
const open = [{ id: 'e1', label: 'Thursday, Nov 19', detail: '2:00 to 5:00 PM · Lakeside', title: 'Thursday practice', place: 'Lakeside', allDay: false, minutes: 180, date: '2026-11-19', clock: '14:00' }];
const copies = [
  { id: 'c-thu', label: 'Ball-striking · Thu, Nov 5', title: 'Ball-striking', weekday: 4, minutes: 195 },
  { id: 'c-fri', label: 'Short game · Fri, Nov 6', title: 'Short game', weekday: 5, minutes: 90 },
];
const sheet = (events = [] as typeof open, extra: Partial<Parameters<typeof NewPlanSheet>[0]> = {}) =>
  render(<NewPlanSheet open onClose={vi.fn()} events={events} copies={[]} roster={['r1']} zone="America/New_York" now={NOW} {...extra} />);
const createButton = (name = 'Create plan') => screen.getByRole('button', { name, hidden: true });
const radio = (name: RegExp) => screen.getByRole('radio', { name, hidden: true });

describe('New plan on an all-day practice (PRAC-C2)', () => {
  const allDay = [{ id: 'e2', label: 'Thursday, Nov 19', detail: 'All day · Lakeside', title: 'Thursday practice', place: 'Lakeside', allDay: true, minutes: null, date: '2026-11-19' }] as unknown as typeof open;
  it('asks for its start and end without Change, and sends them with the plan', async () => {
    sheet(allDay, { initialStart: 'blank' });
    const when = screen.getByRole('group', { name: 'When', hidden: true });
    expect(within(when).getByText('Starts')).toBeTruthy();
    expect(within(when).getByText('Ends')).toBeTruthy();
    // Its own day and place stay the calendar's.
    expect(within(when).queryByText('Day')).toBeNull();
    expect(within(when).queryByRole('textbox', { name: /Place/, hidden: true })).toBeNull();
    fireEvent.click(createButton());
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0]![0].on).toEqual({ eventId: 'e2', times: { startDate: '2026-11-19', startTime: '15:00', endTime: '17:00', timezoneOffset: 300 } });
  });
  it('in the evening, today’s opens on the next free time, never on one that has passed', async () => {
    const today = [{ ...allDay[0]!, label: 'Thursday, Nov 12', date: '2026-11-12' }];
    sheet(today, { initialStart: 'blank', now: new Date('2026-11-12T23:05:00Z') });
    fireEvent.click(createButton());
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0]![0].on.times).toMatchObject({ startDate: '2026-11-12', startTime: '18:30', endTime: '20:30' });
  });
  it('with no time left today, it says so and makes nothing', () => {
    const today = [{ ...allDay[0]!, label: 'Thursday, Nov 12', date: '2026-11-12' }];
    sheet(today, { initialStart: 'blank', now: new Date('2026-11-13T04:40:00Z') });
    expect(screen.getByText('That time has passed. Pick a later one.')).toBeTruthy();
    expect(createButton()).toHaveProperty('disabled', true);
  });
  it('its row can be picked behind Change', () => {
    sheet([...open, ...allDay], { initialStart: 'blank' });
    fireEvent.click(screen.getByRole('button', { name: 'Change', hidden: true }));
    const rows = screen.getAllByRole('radio', { name: /Nov 19/, hidden: true }) as HTMLButtonElement[];
    const row = rows.find((r) => r.textContent?.includes('No times yet'))!;
    expect(row.disabled).toBe(false);
    fireEvent.click(row);
    expect(screen.getByRole('group', { name: 'When', hidden: true })).toBeTruthy();
  });
});

describe('New plan with no practice to plan', () => {
  it('makes a new practice on the next weekday, in one call, with the plan', async () => {
    sheet([], { initialStart: 'blank' });
    expect(screen.getByText('Friday, Nov 13')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change', hidden: true }));
    const when = screen.getByRole('group', { name: 'When', hidden: true });
    fireEvent.change(within(when).getByRole('textbox', { name: /Place/, hidden: true }), { target: { value: 'Lakeside' } });
    fireEvent.click(createButton());
    await waitFor(() => expect(push).toHaveBeenCalledWith('/golf/dashboard/practice/plan/p9/edit'));
    expect(create).toHaveBeenCalledTimes(1);
    const input = create.mock.calls[0]![0];
    expect(input.on.practice).toMatchObject({ title: 'Practice', eventType: 'practice', startDate: '2026-11-13', startTime: '15:00', endTime: '17:00', allDay: false, location: 'Lakeside', requiresRsvp: false, timezoneOffset: 300 });
    expect(input.on.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(input).toMatchObject({ title: 'Practice', roster: ['r1'] });
    expect(input.body.players).toEqual(['r1']);
  });

  it('R2: a failure made nothing, so the sheet says so and Create again sends the same request id', async () => {
    create.mockResolvedValueOnce({ success: false, error: 'That plan couldn’t be saved.' });
    sheet([], { initialStart: 'blank' });
    fireEvent.click(createButton());
    await waitFor(() => expect(screen.getByRole('alert', { hidden: true }).textContent).toBe('That plan couldn’t be saved.'));
    fireEvent.click(createButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(create.mock.calls[1]![0].on.requestId).toBe(create.mock.calls[0]![0].on.requestId);
  });

  it('R4: the new practice runs as long as the starter, rounded to 5 minutes', async () => {
    sheet([], { initialStart: undefined, helper: false });
    expect(radio(/GolfHelm starter/).getAttribute('aria-checked')).toBe('true');
    fireEvent.change(screen.getByRole('combobox', { name: 'Which starter', hidden: true }), { target: { value: 'qualifier-day' } });
    expect(screen.getByText(/3:00 to 8:15 PM/)).toBeTruthy();
    fireEvent.click(createButton());
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0].on.practice).toMatchObject({ startTime: '15:00', endTime: '20:15' });
    // R5: titled from the starter.
    expect(create.mock.calls[0]![0].title).toBe('Qualifier day');
  });
});

describe('New plan with practices to plan', () => {
  it('R1: picks the next practice with no plan; Create plans it without making one', async () => {
    sheet(open, { initialStart: 'blank' });
    expect(screen.getByText('Thursday, Nov 19')).toBeTruthy();
    fireEvent.click(createButton());
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0].on).toEqual({ eventId: 'e1' });
  });

  it('R1: A new practice is behind Change, and makes one', async () => {
    sheet(open, { initialStart: 'blank' });
    fireEvent.click(screen.getByRole('button', { name: 'Change', hidden: true }));
    const which = screen.getByRole('radiogroup', { name: 'Which practice', hidden: true });
    expect(within(which).getAllByRole('radio', { hidden: true }).map((r) => r.textContent)).toEqual([expect.stringContaining('Thursday, Nov 19'), expect.stringContaining('A new practice')]);
    fireEvent.click(radio(/A new practice/));
    expect(screen.getByRole('group', { name: 'When', hidden: true })).toBeTruthy();
    fireEvent.click(createButton());
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0].on.practice).toBeTruthy();
  });

  it('R3: opens on Repeat of the last plan on the same weekday, puts it on today’s roster and titles the plan from it', async () => {
    sheet(open, { copies });
    const repeat = radio(/Repeat Ball-striking/);
    expect(repeat.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(createButton());
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(copy).toHaveBeenCalledWith({ planId: 'c-thu' });
    const input = create.mock.calls[0]![0];
    expect(input.title).toBe('Ball-striking');
    expect(input.body.players).toEqual(['r1']);
    expect(input.body.place).toBe('Lakeside');
  });

  it('R4: a plan longer than the practice says so, and Extend moves the practice’s end through the calendar', async () => {
    sheet(open, { copies });
    expect(screen.getByText(/This plan is 3 h 15; the practice is 3 h/)).toBeTruthy();
    expect(radio(/Fit it later/).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(radio(/Extend the practice to 5:15/));
    fireEvent.click(createButton());
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0].on).toMatchObject({ eventId: 'e1', extend: { startDate: '2026-11-19', startTime: '14:00', endTime: '17:15' } });
  });

  it('R4: Fit it later plans the practice as it is', async () => {
    sheet(open, { copies });
    fireEvent.click(createButton());
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0].on).toEqual({ eventId: 'e1' });
  });

  it('Use on a team template opens on that template, even when another sorts first', async () => {
    const t = (id: string, name: string, len: number) => ({ id, name, minutes: len, body: { ...pastBody, players: [], variants: { main: { blocks: [{ ...pastBody.variants.main.blocks[0]!, len }] }, rain: null } } });
    const templates = [t('t-a', 'A drills', 60), t('t-b', 'Tuesday short game', 90)];
    sheet(open, { templates, template: { name: 'Tuesday short game', body: templates[1]!.body, minutes: 90 } });
    expect(radio(/Team template/).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(createButton());
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0].title).toBe('Tuesday short game');
    expect(create.mock.calls[0]![0].body.variants.main.blocks[0].len).toBe(90);
  });

  it('a copy that can’t be read makes nothing', async () => {
    copy.mockResolvedValueOnce({ success: false, error: 'That plan couldn’t be copied.' });
    sheet(open, { copies });
    fireEvent.click(createButton());
    await waitFor(() => expect(screen.getByRole('alert', { hidden: true }).textContent).toBe('That plan couldn’t be copied.'));
    expect(create).not.toHaveBeenCalled();
  });
});

describe('New plan opened from a cancelled practice’s plan (PRAC-C10)', () => {
  it('opens on that plan, not on the last one for the weekday', async () => {
    sheet(open, { copies, initialCopy: 'c-fri' });
    expect(screen.getByRole('combobox', { name: 'Which plan', hidden: true })).toHaveProperty('value', 'c-fri');
    fireEvent.click(createButton());
    await waitFor(() => expect(copy).toHaveBeenCalledWith({ planId: 'c-fri' }));
  });
  it('says so when that plan isn’t one it can copy', () => {
    sheet(open, { copies, initialCopy: 'gone' });
    expect(screen.getByText('That plan can’t be copied from here').closest('[data-ch-code]')?.getAttribute('data-ch-code')).toBe('CH-13287');
  });
});
