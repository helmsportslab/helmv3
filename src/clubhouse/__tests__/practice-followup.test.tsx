import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMyMakeups, loadPlanFollowUp, type ChPlanFollowUp } from '../data/practice-followup';
import { CH_KEPT_MAX_AGE_MS, clearAllKeptScores, keepScore, keptKey, readKept, staleScores } from '../lib/kept-scores';
import { keepTick, readTicks, staleTicks, tickKey } from '../lib/kept-ticks';
import { KeptSender } from '../screens/practice/KeptSender';
import { MakeupCards } from '../screens/practice/MakeupCard';
import { OwnWorkCheck } from '../screens/practice/OwnWorkCheck';
import { PlayerScores } from '../screens/practice/ScoreEntry';
import { WaitingScores } from '../screens/practice/WaitingScores';
import { PlanFollowUp } from '../screens/practice/PlanFollowUp';

const done = vi.fn();
const complete = vi.fn();
const create = vi.fn();
const toast = vi.fn();
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
vi.mock('@/app/golf/actions/practice-makeups', () => ({
  setOwnWorkDone: (...a: unknown[]) => done(...a),
  completePracticeMakeup: (...a: unknown[]) => complete(...a),
  createPracticeMakeup: (...a: unknown[]) => create(...a),
}));
const record = vi.fn();
vi.mock('@/app/golf/actions/practice-scores', () => ({ recordDrillScore: (...a: unknown[]) => record(...a), clearDrillScore: vi.fn(), setDrillScoreFormat: vi.fn() }));
vi.mock('../ui/Toast', () => ({ useToast: () => toast }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  clearAllKeptScores();
  record.mockReset();
  done.mockReset();
  complete.mockReset();
  create.mockReset();
  toast.mockReset();
  refresh.mockReset();
  logServer.mockReset();
});

describe('OwnWorkCheck (RULES F3)', () => {
  const items = [
    { blockId: 'o1', line: 'Wedges 50 to 90', done: true },
    { blockId: 'o2', line: 'Lag putts', done: false },
  ];

  it('counts what is done and marks a line through the action', async () => {
    done.mockResolvedValue({ success: true, doneAt: 'x' });
    render(<OwnWorkCheck planId="pl" items={items} />);
    expect(screen.getByText('1 of 2 done')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lag putts' }));
    await waitFor(() => expect(done).toHaveBeenCalledWith({ planId: 'pl', blockId: 'o2', done: true }));
    expect(screen.getByText('2 of 2 done')).toBeTruthy();
  });

  it('puts the check back and says so when the save fails (CH-17010)', async () => {
    done.mockResolvedValue({ success: false, error: 'Couldn’t mark it done. Try again.', code: 'CH-17010' });
    render(<OwnWorkCheck planId="pl" items={items} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lag putts' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error', code: 'CH-17010' })));
    expect((screen.getByRole('checkbox', { name: 'Lag putts' }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText('1 of 2 done')).toBeTruthy();
  });

  it('draws nothing with no own work', () => {
    const { container } = render(<OwnWorkCheck planId="pl" items={[]} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('PlanFollowUp (RULES F3, F4)', () => {
  const data: ChPlanFollowUp = {
    planId: 'pl',
    ownWork: { done: 6, of: 8, notDone: [{ name: 'Owen Hart', done: 1, of: 2, overdue: true }] },
    makeups: [{ id: 'm1', name: 'Eli Brooks', due: 'due Fri', state: 'done' }, { id: 'm2', name: 'Lena Park', due: 'due Thu', state: 'open' }],
    players: [{ id: 'p3', name: 'Owen Hart', absent: true }, { id: 'p1', name: 'Eli Brooks', sent: true }],
    today: '2026-12-01',
    lastDue: '2027-01-30',
  };

  it('shows the roll-up and who is not done', () => {
    render(<PlanFollowUp data={data} />);
    fireEvent.click(screen.getByRole('button', { name: 'Own work 6 of 8 done' }));
    expect(screen.getByText('Owen Hart')).toBeTruthy();
    expect(screen.getByText('Overdue')).toBeTruthy();
  });

  const pick = (name: string) => fireEvent.change(screen.getByLabelText('Player'), { target: { value: (screen.getByRole('option', { name }) as HTMLOptionElement).value } });

  it('counts make-ups done and refuses to send without a due date', async () => {
    render(<PlanFollowUp data={data} />);
    fireEvent.click(screen.getByRole('button', { name: 'Make-ups 1 of 2 done' }));
    pick('Owen Hart · absent');
    fireEvent.click(screen.getByRole('button', { name: 'Send make-up' }));
    await waitFor(() => expect(screen.getByText('Pick a due date.')).toBeTruthy());
    expect(create).not.toHaveBeenCalled();
  });

  it('practice-22: nobody is picked for the coach, and Send is off until a player without one is', () => {
    render(<PlanFollowUp data={data} />);
    fireEvent.click(screen.getByRole('button', { name: 'Make-ups 1 of 2 done' }));
    const send = () => screen.getByRole('button', { name: 'Send make-up' }) as HTMLButtonElement;
    expect(screen.getByLabelText('Player').textContent).toContain('Pick a player');
    expect(send().disabled).toBe(true);
    pick('Eli Brooks');
    expect(send().disabled).toBe(true);
    expect(screen.getByText('Eli already has a make-up from this plan.')).toBeTruthy();
    pick('Owen Hart · absent');
    expect(send().disabled).toBe(false);
    expect(screen.queryByText(/already has a make-up/)).toBeNull();
  });

  it('CH-17216 make-ups that didn’t load are never "no make-ups": the sheet says so with Try again, and a new one can still be sent', async () => {
    render(<PlanFollowUp data={{ ...data, makeups: [], makeupsError: true }} />);
    expect(screen.queryByRole('button', { name: 'Make-up' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Make-ups' }));
    const notice = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-ch-code="CH-17216"]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(notice.textContent).toMatch(/The make-ups from this plan didn’t load.*You can still send one/);
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Send make-up' })).toBeTruthy();
  });

  it('CH-17216 a plan with truly no make-ups offers one, with no notice', () => {
    render(<PlanFollowUp data={{ ...data, makeups: [] }} open="makeup" />);
    expect(screen.getByRole('button', { name: 'Make-up' })).toBeTruthy();
    expect(document.querySelector('[data-ch-code="CH-17216"]')).toBeNull();
  });
});

describe('MakeupCards (RULES F4)', () => {
  it('says when it is due, lists what to do, and marks it done', async () => {
    complete.mockResolvedValue({ success: true, completedAt: 'x' });
    render(<MakeupCards items={[{ id: 'mk', title: 'Make-up · Thursday', due: 'due Fri', overdue: false, done: false, minutes: 30, stops: [{ key: 'w', title: 'Warm-up', minutes: 30, place: 'Range', line: '' }] }]} />);
    expect(screen.getByText('Make-up · due Fri')).toBeTruthy();
    expect(screen.getByText('Warm-up')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
    await waitFor(() => expect(complete).toHaveBeenCalledWith({ planId: 'mk', done: true }));
    await waitFor(() => expect(screen.getByText('Done')).toBeTruthy());
  });

  it('says so when marking fails (CH-17010)', async () => {
    complete.mockResolvedValue({ success: false, error: 'Couldn’t mark the make-up done. Try again.', code: 'CH-17010' });
    render(<MakeupCards items={[{ id: 'mk', title: 'Make-up · Thursday', due: 'due Fri', overdue: true, done: false, minutes: 30, stops: null }]} />);
    expect(screen.getByText('Overdue')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ code: 'CH-17010' })));
  });

  it('CH-17215 make-ups that didn’t load say so under Make-ups with Try again, never leave the section off', () => {
    render(<MakeupCards items={null} />);
    const notice = document.querySelector<HTMLElement>('[data-ch-code="CH-17215"]')!;
    expect(notice.textContent).toMatch(/Your make-ups didn’t load/);
    expect(screen.getByRole('heading', { name: 'Make-ups' })).toBeTruthy();
    fireEvent.click(within(notice).getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalled();
  });

  it('CH-17215 no make-ups at all draws nothing', () => {
    const { container } = render(<MakeupCards items={[]} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('make-up reads (CH-17215, CH-17216)', () => {
  const PLAN = { id: 'pl', team_id: 't1', kind: 'event', status: 'published', event_id: 'e1', published_version: 2 };
  const isMakeupRead = (filters: Array<[string, unknown[]]>) => filters.some(([k, a]) => k === 'eq' && a[0] === 'kind' && a[1] === 'makeup');
  const planWith = (makeups: { data?: unknown; error?: unknown }) => {
    tables.current = {
      golf_practice_plans: (filters) => (isMakeupRead(filters) ? makeups : { data: PLAN }),
      golf_events: { data: { start_time: '2026-12-01T20:00:00Z' } },
      golf_practice_plan_versions: { data: { body: null } },
    };
  };

  it('a player’s make-ups that fail to read are null (didn’t load) and logged; none, or Practice not set up, are an empty list', async () => {
    tables.current = { 'rpc:golf_practice_my_makeups': { error: { code: 'XX000', message: 'boom' } } };
    expect(await loadMyMakeups('t1', 'p1')).toBeNull();
    expect(logServer).toHaveBeenCalledWith('practice.makeups', 'my make-ups', expect.anything(), 'practice_plans');
    logServer.mockReset();
    tables.current = { 'rpc:golf_practice_my_makeups': { data: [] } };
    expect(await loadMyMakeups('t1', 'p1')).toEqual([]);
    // No answer is the function not there (PGRST202): Practice isn't set up, which is none, not a failure.
    tables.current = {};
    expect(await loadMyMakeups('t1', 'p1')).toEqual([]);
    expect(logServer).not.toHaveBeenCalledWith('practice.makeups', 'my make-ups', expect.anything(), 'practice_plans');
  });

  it('a coach’s make-ups that fail to read carry makeupsError, never an empty list that reads as none', async () => {
    planWith({ error: { code: 'XX000', message: 'boom' } });
    const failed = (await loadPlanFollowUp('pl')) as ChPlanFollowUp | null;
    expect(failed?.makeupsError).toBe(true);
    expect(failed?.makeups).toEqual([]);
    expect(logServer).toHaveBeenCalledWith('practice.followup', 'make-ups', expect.anything(), 'practice_plans');
    planWith({ data: [] });
    const none = (await loadPlanFollowUp('pl')) as ChPlanFollowUp | null;
    expect(none?.makeupsError).toBeUndefined();
    expect(none?.makeups).toEqual([]);
  });

  it('practice-22: players marked absent come first, and one who already has a make-up from this plan is marked', async () => {
    const body = { v: 2, focus: '', notes: '', place: '', arrivalBufferMin: 15, bring: [], players: ['p1', 'p2', 'p3'], groups: [], variants: { main: { blocks: [] }, rain: null } };
    const names = [['p1', 'Ada'], ['p2', 'Bo'], ['p3', 'Cy']].map(([id, first_name]) => ({ id, first_name, last_name: 'Test' }));
    const load = (absent: { data?: unknown; error?: unknown }) => {
      planWith({ data: [{ id: 'mk', for_player_id: 'p2', due_on: '2026-12-04', completed_at: null }] });
      tables.current = { ...tables.current, golf_practice_plan_versions: { data: { body } }, 'rpc:golf_player_profiles': { data: names }, golf_event_attendance: absent };
      return loadPlanFollowUp('pl');
    };
    const ready = await load({ data: [{ player_id: 'p3' }] });
    expect((ready as ChPlanFollowUp).players).toEqual([
      { id: 'p3', name: 'Cy Test', absent: true },
      { id: 'p1', name: 'Ada Test' },
      { id: 'p2', name: 'Bo Test', sent: true },
    ]);
    // Attendance that won't load only loses the order.
    const unread = await load({ error: { message: 'down' } });
    expect((unread as ChPlanFollowUp).players.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('with no signal, a player’s own entries are kept on this phone (PRAC-C6)', () => {
  const KEPT = 'Saved on this phone. It sends when you have signal.';
  const noSignal = () => Promise.reject(new TypeError('Load failed'));
  const drill = { blockId: 'b1', drillId: 'd1', name: 'Six-footers', format: { type: 'makes' as const, attempts: 10 }, outcomes: [] };
  const scores = <PlayerScores planId="pl" playerId="me" drills={[drill]} results={[]} userId="u1" />;
  const field = () => screen.getByRole('textbox', { name: 'Your score for Six-footers' }) as HTMLInputElement;

  it('keeps a score, shows it again when the page is opened again, and sends it once', async () => {
    record.mockImplementation(noSignal);
    const first = render(scores);
    fireEvent.change(field(), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(KEPT)).toBeTruthy();
    expect(toast).not.toHaveBeenCalled();
    expect(screen.queryByText('Saved')).toBeNull();
    expect(readKept(keptKey('u1', 'pl'))).toEqual([expect.objectContaining({ blockId: 'b1', drillId: 'd1', playerId: 'me', value: 8 })]);
    first.unmount();

    const again = render(scores);
    expect(field().value).toBe('8');
    expect(screen.getByText(KEPT)).toBeTruthy();
    again.unmount();

    record.mockReset().mockResolvedValue({ success: true, id: 'r1' });
    render(<><KeptSender userId="u1" planId="pl" />{scores}</>);
    fireEvent(window, new Event('online'));
    await waitFor(() => expect(screen.queryByText(KEPT)).toBeNull());
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ planId: 'pl', blockId: 'b1', drillId: 'd1', playerId: 'me', value: 8, keptAt: expect.any(Number), writerId: 'u1' }));
    expect(field().value).toBe('8');
    expect(screen.getByText('Saved')).toBeTruthy();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('says a kept score the server refused, on its own row', async () => {
    record.mockImplementation(noSignal);
    render(<><KeptSender userId="u1" planId="pl" />{scores}</>);
    fireEvent.change(field(), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(KEPT);
    record.mockReset().mockResolvedValue({ success: false, error: 'This practice was taken down.', code: 'CH-17112' });
    fireEvent(window, new Event('online'));
    expect((await screen.findByRole('alert')).textContent).toBe('Your 8/10 wasn’t saved. This practice was taken down.');
    expect(screen.queryByText('Saved')).toBeNull();
    expect(field().value).toBe('');
  });

  it('still says a refused score after the page is opened again', async () => {
    record.mockImplementation(noSignal);
    const first = render(<><KeptSender userId="u1" planId="pl" />{scores}</>);
    fireEvent.change(field(), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(KEPT);
    record.mockReset().mockResolvedValue({ success: false, error: 'This practice was taken down.', code: 'CH-17112' });
    fireEvent(window, new Event('online'));
    await screen.findByRole('alert');
    first.unmount();
    expect(window.localStorage.getItem(keptKey('u1', 'pl')!)).toContain('This practice was taken down.');
    render(<><KeptSender userId="u1" planId="pl" />{scores}</>);
    expect((await screen.findByRole('alert')).textContent).toBe('Your 8/10 wasn’t saved. This practice was taken down.');
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('keeps a score, and the ones after it, when someone else is signed in by now, and sends them once their writer is back', async () => {
    const second = { ...drill, blockId: 'b2', drillId: 'd2', name: 'Lag putts' };
    const key = keptKey('u1', 'pl');
    keepScore(key, { blockId: 'b1', drillId: 'd1', playerId: 'me', value: 8 }, Date.now() - 2000);
    keepScore(key, { blockId: 'b2', drillId: 'd2', playerId: 'me', value: 5 }, Date.now() - 1000);
    record.mockReset().mockResolvedValue({ success: false, error: 'Not signed in as the person who entered this score.', notWriter: true });
    render(<><KeptSender userId="u1" planId="pl" /><PlayerScores planId="pl" playerId="me" drills={[drill, second]} results={[]} userId="u1" /></>);
    await waitFor(() => expect(record).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(record).toHaveBeenCalledTimes(1);
    expect(readKept(key).map((k) => k.value)).toEqual([8, 5]);
    expect(screen.getAllByText(KEPT)).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(toast).not.toHaveBeenCalled();
    record.mockReset().mockResolvedValue({ success: true, id: 'r' });
    fireEvent(window, new Event('online'));
    await waitFor(() => expect(readKept(key)).toEqual([]));
    expect(record.mock.calls.map((c) => (c[0] as { writerId: string; value: number }).value)).toEqual([8, 5]);
  });

  it('keeps a score when the server fails for a moment, sends the next one, and tries it again', async () => {
    const second = { ...drill, blockId: 'b2', drillId: 'd2', name: 'Lag putts' };
    record.mockImplementation(noSignal);
    render(<><KeptSender userId="u1" planId="pl" /><PlayerScores planId="pl" playerId="me" drills={[drill, second]} results={[]} userId="u1" /></>);
    for (const [name, value] of [['Six-footers', '8'], ['Lag putts', '5']] as const) {
      const box = screen.getByRole('textbox', { name: `Your score for ${name}` });
      fireEvent.change(box, { target: { value } });
      fireEvent.click(box.closest('.ch-prc-score__row')!.querySelector('.ch-prc-score__act button')!);
      await waitFor(() => expect(readKept(keptKey('u1', 'pl')).some((k) => k.value === Number(value))).toBe(true));
    }
    record.mockReset().mockResolvedValueOnce({ success: false, error: 'Couldn’t save the score.', code: 'CH-17006' }).mockResolvedValue({ success: true, id: 'r' });
    fireEvent(window, new Event('online'));
    await waitFor(() => expect(record).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(readKept(keptKey('u1', 'pl')).map((k) => k.drillId)).toEqual(['d1']));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field().value).toBe('8');
    fireEvent(window, new Event('online'));
    await waitFor(() => expect(readKept(keptKey('u1', 'pl'))).toEqual([]));
  });

  it('a refused score entered again and refused again never reads Saved', async () => {
    record.mockImplementation(noSignal);
    render(<><KeptSender userId="u1" planId="pl" />{scores}</>);
    fireEvent.change(field(), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(KEPT);
    record.mockReset().mockResolvedValue({ success: false, error: 'This practice was taken down.', code: 'CH-17112' });
    fireEvent(window, new Event('online'));
    await screen.findByRole('alert');
    fireEvent.change(field(), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'This practice was taken down.' })));
    expect(screen.queryByText('Saved')).toBeNull();
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('a score saved before a refusal no longer reads as the saved one, and the page is read again for the newer score', async () => {
    record.mockResolvedValue({ success: true, id: 'r1' });
    render(<><KeptSender userId="u1" planId="pl" />{scores}</>);
    fireEvent.change(field(), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Save|Update)$/ }));
    await screen.findByText('Saved');
    record.mockReset().mockImplementation(noSignal);
    fireEvent.change(field(), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: /^(Save|Update)$/ }));
    await screen.findByText(KEPT);
    refresh.mockReset();
    record.mockReset().mockResolvedValue({ success: false, error: 'A newer score was saved for this player.', code: 'CH-17112' });
    fireEvent(window, new Event('online'));
    expect((await screen.findByRole('alert')).textContent).toBe('Your 7/10 wasn’t saved. A newer score was saved for this player.');
    expect(screen.queryByText('Saved')).toBeNull();
    expect(field().value).toBe('');
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it('a refused score stays said until it is entered again and saved', async () => {
    record.mockImplementation(noSignal);
    const first = render(<><KeptSender userId="u1" planId="pl" />{scores}</>);
    fireEvent.change(field(), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(KEPT);
    record.mockReset().mockResolvedValue({ success: false, error: 'This practice was taken down.', code: 'CH-17112' });
    fireEvent(window, new Event('online'));
    await screen.findByRole('alert');
    record.mockReset().mockResolvedValue({ success: false, error: 'Not signed in.' });
    fireEvent.change(field(), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Not signed in.' })));
    first.unmount();
    render(scores);
    expect(screen.getByRole('alert').textContent).toContain('Your 8/10 wasn’t saved.');
    record.mockReset().mockResolvedValue({ success: true, id: 'r1' });
    fireEvent.change(field(), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a refused make-up marked again and refused again never reads done', async () => {
    complete.mockImplementation(noSignal);
    const makeup = [{ id: 'mk', title: 'Make-up · Thursday', due: 'due Fri', overdue: false, done: false, minutes: 30, stops: null }];
    render(<><KeptSender userId="u1" /><MakeupCards items={makeup} userId="u1" /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
    await screen.findByText(KEPT);
    complete.mockReset().mockResolvedValue({ success: false, error: 'This make-up was taken back.' });
    fireEvent(window, new Event('online'));
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark done' }));
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: 'Mark done' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Not done yet' })).toBeNull();
  });

  it('keeps an own work tick and a make-up, and sends both from Practice home', async () => {
    done.mockImplementation(noSignal);
    complete.mockImplementation(noSignal);
    const items = [{ blockId: 'o2', line: 'Lag putts', done: false }];
    const makeup = [{ id: 'mk', title: 'Make-up · Thursday', due: 'due Fri', overdue: false, done: false, minutes: 30, stops: null }];
    const page = <><OwnWorkCheck planId="pl" items={items} userId="u1" /><MakeupCards items={makeup} userId="u1" /></>;
    const first = render(page);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lag putts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
    await waitFor(() => expect(screen.getAllByText(KEPT)).toHaveLength(2));
    expect(toast).not.toHaveBeenCalled();
    first.unmount();

    done.mockReset().mockResolvedValue({ success: true, doneAt: 'x' });
    complete.mockReset().mockResolvedValue({ success: true });
    render(<><KeptSender userId="u1" />{page}</>);
    await waitFor(() => expect(screen.queryByText(KEPT)).toBeNull());
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith({ planId: 'pl', blockId: 'o2', done: true, writerId: 'u1', keptAt: expect.any(Number), sentAt: expect.any(Number) });
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith({ planId: 'mk', done: true, writerId: 'u1', keptAt: expect.any(Number), sentAt: expect.any(Number) });
    expect(screen.getByText('1 of 1 done')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Not done yet' })).toBeTruthy();
  });

  it('puts a kept tick back when the server refuses it, and says so', async () => {
    done.mockImplementation(noSignal);
    render(<><KeptSender userId="u1" /><OwnWorkCheck planId="pl" items={[{ blockId: 'o2', line: 'Lag putts', done: false }]} userId="u1" /></>);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lag putts' }));
    await screen.findByText(KEPT);
    done.mockReset().mockResolvedValue({ success: false, error: 'That isn’t on your plan any more.' });
    fireEvent(window, new Event('online'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: '“Lag putts, done” wasn’t saved. That isn’t on your plan any more.' })));
    // The page is behind: it is read again.
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText('0 of 1 done')).toBeTruthy();
  });

  it.each([
    ['someone else is signed in by now', { success: false, error: 'Not signed in as the person who marked this.', notWriter: true }, 1],
    ['the server fails for a moment', { success: false, error: 'Couldn’t mark it done. Try again.', retry: true }, 2],
  ])('keeps a tick when %s, says nothing, and sends it later', async (_when, answer, tried) => {
    const key = tickKey('u1');
    keepTick(key, { kind: 'own', planId: 'pl', blockId: 'o1', done: true }, Date.now() - 2000);
    keepTick(key, { kind: 'own', planId: 'pl', blockId: 'o2', done: true }, Date.now() - 1000);
    done.mockResolvedValue(answer);
    render(<KeptSender userId="u1" />);
    await waitFor(() => expect(done).toHaveBeenCalledTimes(tried));
    await act(async () => {});
    expect(done).toHaveBeenCalledTimes(tried);
    expect(readTicks(key).map((t) => t.blockId)).toEqual(['o1', 'o2']);
    expect(toast).not.toHaveBeenCalled();
    done.mockReset().mockResolvedValue({ success: true, doneAt: 'x' });
    fireEvent(window, new Event('online'));
    await waitFor(() => expect(readTicks(key)).toEqual([]));
  });

  it('names every tick the server refused, even after the player has moved on', async () => {
    const key = tickKey('u1');
    keepTick(key, { kind: 'own', planId: 'pl', blockId: 'o1', done: false, label: 'Lag putts' }, Date.now() - 2000);
    keepTick(key, { kind: 'makeup', planId: 'mk', blockId: null, done: true }, Date.now() - 1000);
    let answer: (r: unknown) => void = () => {};
    done.mockReturnValue(new Promise((r) => (answer = r)));
    complete.mockResolvedValue({ success: false, error: 'This make-up was taken back.' });
    const page = render(<KeptSender userId="u1" />);
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    page.unmount();
    await act(async () => answer({ success: false, error: 'This was marked done since, so it stays done.' }));
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    expect(toast.mock.calls[0]![0]).toMatchObject({ code: 'CH-17010', title: '“Lag putts, not done” wasn’t saved. This was marked done since, so it stays done. “A make-up, done” wasn’t saved. This make-up was taken back.' });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('a tap that is sent straight away says who it is for', async () => {
    done.mockResolvedValue({ success: true, doneAt: 'x' });
    complete.mockResolvedValue({ success: true });
    record.mockResolvedValue({ success: true, id: 'r1' });
    const makeup = [{ id: 'mk', title: 'Make-up · Thursday', due: 'due Fri', overdue: false, done: false, minutes: 30, stops: null }];
    render(<><OwnWorkCheck planId="pl" items={[{ blockId: 'o2', line: 'Lag putts', done: false }]} userId="u1" /><MakeupCards items={makeup} userId="u1" />{scores}</>);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lag putts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark done' }));
    fireEvent.change(field(), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(record).toHaveBeenCalledWith(expect.objectContaining({ value: 8, writerId: 'u1' })));
    expect(done).toHaveBeenCalledWith({ planId: 'pl', blockId: 'o2', done: true, writerId: 'u1' });
    expect(complete).toHaveBeenCalledWith({ planId: 'mk', done: true, writerId: 'u1' });
  });

  it('a kept tick stays when marking that line again fails', async () => {
    const key = tickKey('u1');
    keepTick(key, { kind: 'own', planId: 'pl', blockId: 'o2', done: true, label: 'Lag putts' }, Date.now() - 5000);
    const [kept] = readTicks(key);
    done.mockResolvedValue({ success: false, error: 'Couldn’t mark it done. Try again.' });
    render(<OwnWorkCheck planId="pl" items={[{ blockId: 'o2', line: 'Lag putts', done: false }]} userId="u1" />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lag putts' }));
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
    expect(readTicks(key)).toEqual([kept]);
    expect(screen.getByText('1 of 1 done')).toBeTruthy();
    expect(screen.getByText(KEPT)).toBeTruthy();
  });

  describe('a mark that waited more than a week (WaitingScores)', () => {
    const key = tickKey('u1');
    const ago = () => Date.now() - CH_KEPT_MAX_AGE_MS - 60_000;
    const old = () => keepTick(key, { kind: 'own', planId: 'pl', blockId: 'o2', done: true, label: 'Lag putts' }, ago());
    const items = [{ blockId: 'o2', line: 'Lag putts', done: false }];

    it('is not sent by itself and never reads done; the player is told, and sends it', async () => {
      old();
      done.mockResolvedValue({ success: true, doneAt: 'x' });
      render(<><KeptSender userId="u1" planId="pl" /><WaitingScores userId="u1" planId="pl" /><OwnWorkCheck planId="pl" items={items} userId="u1" /></>);
      const box = await screen.findByRole('region', { name: 'Something you marked was never sent' });
      await act(async () => {});
      expect(done).not.toHaveBeenCalled();
      expect(screen.getByText('0 of 1 done')).toBeTruthy();
      expect(within(box).getByText(/^Marked /)).toBeTruthy();
      fireEvent.click(within(box).getByRole('button', { name: 'Send Lag putts, done' }));
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Something you marked was never sent' })).toBeNull());
      expect(done).toHaveBeenCalledWith(expect.objectContaining({ planId: 'pl', blockId: 'o2', done: true, writerId: 'u1', keptAt: expect.any(Number) }));
      expect(screen.getByText('1 of 1 done')).toBeTruthy();
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('stays when it can’t be sent, and says why when it was refused', async () => {
      old();
      done.mockImplementation(noSignal);
      render(<WaitingScores userId="u1" />);
      const send = await screen.findByRole('button', { name: 'Send Lag putts, done' });
      fireEvent.click(send);
      await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: '“Lag putts, done” wasn’t sent. It’s still on this phone.' })));
      expect(staleTicks(key)).toHaveLength(1);
      done.mockReset().mockResolvedValue({ success: false, error: 'That isn’t on your plan any more.' });
      fireEvent.click(send);
      await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: '“Lag putts, done” wasn’t saved. That isn’t on your plan any more.' })));
      expect(screen.queryByRole('region')).toBeNull();
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('is deleted only when the player says so, with a way back', async () => {
      old();
      const kept = staleTicks(key);
      render(<WaitingScores userId="u1" />);
      fireEvent.click(await screen.findByRole('button', { name: 'Delete Lag putts, done' }));
      expect(staleTicks(key)).toEqual([]);
      act(() => (toast.mock.calls[0]![0] as { action: { run: () => void } }).action.run());
      expect(staleTicks(key)).toEqual(kept);
      expect(done).not.toHaveBeenCalled();
    });

    it('shares one list with old scores, and a plan’s page shows only its own', async () => {
      old();
      keepTick(key, { kind: 'makeup', planId: 'mk', blockId: null, done: false }, ago());
      keepScore(keptKey('u1', 'pl'), { blockId: 'b1', drillId: 'd1', playerId: 'me', value: 8 }, ago());
      const home = render(<WaitingScores userId="u1" />);
      expect(await screen.findByRole('region', { name: '3 things were never sent' })).toBeTruthy();
      expect(screen.getByText('A make-up, not done')).toBeTruthy();
      home.unmount();
      render(<WaitingScores userId="u1" planId="mk" />);
      expect(await screen.findByRole('region', { name: 'Something you marked was never sent' })).toBeTruthy();
    });
  });

  it('a score kept past a week never reads Saved', async () => {
    record.mockImplementation(noSignal);
    const start = Date.now();
    const clock = vi.spyOn(Date, 'now');
    try {
      render(<><WaitingScores userId="u1" planId="pl" />{scores}</>);
      fireEvent.change(field(), { target: { value: '8' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await screen.findByText(KEPT);
      clock.mockReturnValue(start + CH_KEPT_MAX_AGE_MS + 60_000);
      fireEvent(window, new StorageEvent('storage', { key: null }));
      expect(await screen.findByRole('region', { name: 'A score was never sent' })).toBeTruthy();
      expect(screen.queryByText('Saved')).toBeNull();
      expect(field().value).toBe('');
      expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    } finally {
      clock.mockRestore();
    }
  });

  it('a kept score goes with the scoring it was entered under', async () => {
    record.mockImplementation(noSignal);
    render(<><KeptSender userId="u1" planId="pl" />{scores}</>);
    fireEvent.change(field(), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(KEPT);
    record.mockReset().mockResolvedValue({ success: true, id: 'r1' });
    fireEvent(window, new Event('online'));
    await waitFor(() => expect(record).toHaveBeenCalledWith(expect.objectContaining({ value: 8, format: { type: 'makes', attempts: 10 } })));
  });

  describe('a score that waited more than a week (WaitingScores)', () => {
    const key = keptKey('u1', 'pl');
    const old = () => keepScore(key, { blockId: 'b1', drillId: 'd1', playerId: 'me', value: 8, label: { drill: 'Six-footers', score: '8/10' } }, Date.now() - CH_KEPT_MAX_AGE_MS - 60_000);

    it('is not sent by itself; the player is told, and sends it', async () => {
      old();
      record.mockResolvedValue({ success: true, id: 'r1' });
      render(<><KeptSender userId="u1" /><WaitingScores userId="u1" /></>);
      const box = await screen.findByRole('region', { name: 'A score was never sent' });
      await act(async () => {});
      expect(record).not.toHaveBeenCalled();
      expect(within(box).getByText('Six-footers, 8/10')).toBeTruthy();
      fireEvent.click(within(box).getByRole('button', { name: 'Send Six-footers, 8/10' }));
      await waitFor(() => expect(screen.queryByRole('region', { name: 'A score was never sent' })).toBeNull());
      expect(record).toHaveBeenCalledWith(expect.objectContaining({ planId: 'pl', blockId: 'b1', drillId: 'd1', playerId: 'me', value: 8, keptAt: expect.any(Number), writerId: 'u1' }));
      expect(staleScores(key)).toEqual([]);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('stays when it can’t be sent, and says why it was refused when it was', async () => {
      old();
      record.mockImplementation(noSignal);
      render(<WaitingScores userId="u1" />);
      const send = await screen.findByRole('button', { name: 'Send Six-footers, 8/10' });
      fireEvent.click(send);
      await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error', title: 'The score wasn’t sent. It’s still on this phone.' })));
      expect(staleScores(key)).toHaveLength(1);
      record.mockReset().mockResolvedValue({ success: false, error: 'A newer score was saved for this player.', code: 'CH-17112' });
      fireEvent.click(send);
      await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'The score wasn’t saved. A newer score was saved for this player.' })));
      expect(screen.queryByRole('region')).toBeNull();
    });

    it('is deleted only when the player says so, with a way back', async () => {
      old();
      const kept = staleScores(key)[0]!;
      render(<WaitingScores userId="u1" />);
      fireEvent.click(await screen.findByRole('button', { name: 'Delete Six-footers, 8/10' }));
      expect(staleScores(key)).toEqual([]);
      expect(screen.queryByRole('region')).toBeNull();
      const said = toast.mock.calls[0]![0] as { title: string; action: { label: string; run: () => void } };
      expect(said).toMatchObject({ title: 'Score deleted', action: { label: 'Undo' } });
      act(() => said.action.run());
      expect(staleScores(key)).toEqual([kept]);
      expect(record).not.toHaveBeenCalled();
    });

    it('goes when that score is entered again, and is named by the drill when it was kept', async () => {
      keepScore(key, { blockId: drill.blockId, drillId: drill.drillId, playerId: 'me', value: 3 }, Date.now() - CH_KEPT_MAX_AGE_MS - 60_000);
      record.mockImplementation(noSignal);
      render(<><WaitingScores userId="u1" planId="pl" />{scores}</>);
      expect(await screen.findByText('A drill score, 3')).toBeTruthy();
      fireEvent.change(screen.getByLabelText(`Your score for ${drill.name}`), { target: { value: '8' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await screen.findByText(KEPT);
      expect(staleScores(key)).toEqual([]);
      expect(screen.queryByText('A drill score, 3')).toBeNull();
      expect(readKept(key)[0]).toMatchObject({ value: 8, label: { drill: drill.name } });
    });

    it('on a plan’s page shows that plan’s only, and nothing with none waiting', () => {
      old();
      const { container } = render(<WaitingScores userId="u1" planId="other" />);
      expect(container.innerHTML).toBe('');
    });
  });

  it('sign-out leaves nothing behind for the next person', async () => {
    done.mockImplementation(noSignal);
    render(<OwnWorkCheck planId="pl" items={[{ blockId: 'o2', line: 'Lag putts', done: false }]} userId="u1" />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Lag putts' }));
    await screen.findByText(KEPT);
    clearAllKeptScores();
    expect(window.localStorage.length).toBe(0);
  });
});
