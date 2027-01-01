import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Class awareness (P-10), player side: the Class status panel on Classes (what they are doing now, what coaches see,
 * the sharing switch, No class today, the quiet notices) and the class detail's status switch and exams. Every new
 * Classes code in docs/clubhouse/catalog/classes.md (CH-12070 to CH-12076, CH-12170 to CH-12172, CH-12270, CH-12570,
 * CH-12870), found by its number; and the held-pushes row on the panel (CH-12077, CH-12271).
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/classes' }));
vi.mock('@/app/golf/actions/calendar-sync', () => ({ syncClassToCalendar: vi.fn(), removeClassFromCalendar: vi.fn(), syncClassesToCalendar: vi.fn(async () => []), removeClassesFromCalendar: vi.fn(async () => []) }));
vi.mock('@/app/golf/actions/schedule-image', () => ({ extractClassesFromScheduleImage: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
const live = vi.hoisted(() => ({
  day: null as import('@/lib/golf/class-day-shape').ChMyClassDay | null,
  status: 'ready' as 'idle' | 'loading' | 'ready' | 'error',
  now: null as number | null,
  refetch: vi.fn(async () => {}),
  refetchMine: vi.fn(async () => {}),
}));
vi.mock('../lib/use-class-day', () => ({
  useMyClassDay: (opts: { enabled?: boolean } = {}) => ({ day: opts.enabled === false ? null : live.day, status: live.status, now: live.now, refetch: live.refetch }),
  refetchMyClassDay: live.refetchMine,
}));
// The pickers are their own components with their own tests; here a date or a time is a plain input so a test can set any value.
vi.mock('../ui/DateField', () => ({ DateField: ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} /> }));
vi.mock('../ui/TimeField', () => ({ TimeField: ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} /> }));
import './dialog-polyfill';

import type { ChMyClassDay, ChClassBlock, ChClassDayPlayer } from '@/lib/golf/class-day-shape';
import type { ChClassesWrites } from '../screens/classes/writes';
import type { ChClassStatusWrites, ChExam } from '../screens/classes/class-status-writes';
import { ClassesView } from '../screens/classes/ClassesView';
import { PREVIEW_CLASSES } from '../preview/fixtures-classes';
import { ClubhouseMarker } from '../shell/context';
import { ToastProvider } from '../ui/Toast';

const ROLE = 'player' as const;
const TODAY = '2026-10-14';
const z = (hhmm: string, day = TODAY) => `${day}T${hhmm}:00.000Z`;
const at = (hhmm: string) => Date.parse(z(hhmm));
const ECON = PREVIEW_CLASSES.classes.list.find((c) => c.code === 'ECON 310')!;
const STAT = PREVIEW_CLASSES.classes.list.find((c) => c.code === 'STAT 201')!;
const block = (id: string, from: string, to: string, label: string): ChClassBlock => ({ classId: id, label, kind: 'class', source: 'pattern', startsAt: z(from), endsAt: z(to) });
const BLOCKS = [block(ECON.id, '14:10', '15:25', 'ECON 310 - Intermediate Macroeconomics'), block('c-engl', '17:25', '18:15', 'ENGL 105 - Writing in the Disciplines')];
const me = (over: Partial<ChClassDayPlayer> = {}): ChClassDayPlayer => ({ playerId: 'p1', firstName: 'Jonah', lastName: 'Okafor', avatarUrl: null, tracked: true, holds: true, onCourse: false, offToday: false, away: null, blocks: BLOCKS, ...over });
const myDay = (over: Partial<ChMyClassDay> = {}): ChMyClassDay => ({
  on: TODAY,
  teamId: 't1',
  teamTimeZone: 'America/New_York',
  classTimeZone: 'America/New_York',
  term: { id: 't', label: 'Fall 2026', classesStart: '2026-08-24', classesEnd: '2026-12-11', examsEnd: '2026-12-18', timeZone: 'America/New_York', phase: 'classes' },
  settings: { shareStatus: true, holdPushes: true },
  player: me(),
  blocks: BLOCKS,
  untaggedClasses: 0,
  unusableClasses: [],
  held: null,
  fetchedAt: Date.now(),
  ...over,
});

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}

function classWrites(over: Partial<ChClassesWrites> = {}): ChClassesWrites {
  return {
    save: vi.fn(async () => ({ success: true })),
    remove: vi.fn(async () => ({ success: true })),
    removeAll: vi.fn(async () => ({ success: true })),
    sync: vi.fn(async () => ({ success: true })),
    importRows: vi.fn(async () => ({ success: true })),
    read: vi.fn(async () => ({ ok: true as const, rows: [], warnings: [] })),
    ...over,
  } as unknown as ChClassesWrites;
}
function statusWrites(over: Partial<ChClassStatusWrites> = {}) {
  const exams: ChExam[] = [];
  const w = {
    setShare: vi.fn(async () => ({ success: true })),
    setHold: vi.fn(async () => ({ success: true })),
    deliverNow: vi.fn(async () => ({ success: true, data: { released: 0 } })),
    markNoClass: vi.fn(async () => ({ success: true, data: { ids: ['x1'] } })),
    undoNoClass: vi.fn(async () => ({ success: true })),
    setClassStatusEnabled: vi.fn(async () => ({ success: true })),
    tagUntagged: vi.fn(async () => ({ success: true })),
    loadExams: vi.fn(async () => [...exams]),
    addExam: vi.fn(async (v: { on: string; start: string; end: string; label: string }) => {
      exams.push({ id: 'e1', ...v });
      return { success: true, data: { id: 'e1' } };
    }),
    removeExam: vi.fn(async (id: string) => {
      exams.splice(0, exams.length, ...exams.filter((e) => e.id !== id));
      return { success: true };
    }),
    ...over,
  };
  return w as typeof w & ChClassStatusWrites;
}
function show(opts: { aware?: boolean; writes?: ChClassesWrites; status?: ChClassStatusWrites } = {}) {
  const status = opts.status ?? statusWrites();
  const writes = opts.writes ?? classWrites();
  const view = render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <ClubhouseMarker role={ROLE}>
          <div className="ch-root" data-ui="clubhouse">
            <ClassesView data={PREVIEW_CLASSES} writes={writes} statusWrites={opts.aware === false ? undefined : status} />
          </div>
        </ClubhouseMarker>
      </ToastProvider>
    </LazyMotion>,
  );
  return { status, writes, view };
}
const panel = () => document.querySelector('.ch-ca-panel') as HTMLElement | null;

beforeEach(() => {
  hapticSpy.mockClear();
  router.push.mockClear();
  live.day = myDay();
  live.status = 'ready';
  live.now = at('14:30');
  live.refetch.mockClear();
  live.refetchMine.mockClear();
});
afterEach(() => cleanup());

describe('Class status panel', () => {
  it('shows the player’s own state, the row a coach reads, and the true sentence about the team calendar', () => {
    show();
    const p = within(panel()!);
    // The player's state and the line coaches read are the same words, so they are there once.
    expect(p.getAllByText('In class until 11:25 AM')).toHaveLength(1);
    expect(p.getByRole('group', { name: 'Coaches see Jonah Okafor: In class until 11:25 AM' })).toBeTruthy();
    expect(p.getByText(/Coaches see the line above\. Your coaches can see your classes, when they meet and where\. Your teammates can’t\./)).toBeTruthy();
    // The old claims are gone.
    expect(document.body.textContent).not.toMatch(/Teammates never|Room hidden from coaches/);
    expect(panel()!.getAttribute('data-ch-code')).toBe('CH-12870');
  });

  it('without class status writes (the preview) there is no panel and the page says what it said', () => {
    show({ aware: false });
    expect(panel()).toBeNull();
    expect(document.body.textContent).toContain('Your teammates can’t.');
  });

  it('CAL-C39 the panel and the note say one thing, once, about who sees a class: coaches, never teammates', () => {
    show();
    expect(document.body.textContent!.split('Your coaches can see your classes, when they meet and where. Your teammates can’t.')).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(/teammates can see/);
  });

  it('with sharing off, coaches see "No class status" and the player still sees their own state', () => {
    live.day = myDay({ settings: { shareStatus: false, holdPushes: true }, player: me({ tracked: false }) });
    show();
    const p = within(panel()!);
    expect(p.getByText('In class until 11:25 AM', { selector: 'p' })).toBeTruthy();
    expect(p.getByText('No class status')).toBeTruthy();
    expect((p.getByRole('switch', { name: 'Share class status with coaches' }) as HTMLInputElement).checked).toBe(false);
  });

  it('CAL-C72 before the coach sets the term it is one quiet line under the classes and the sharing switch, not the full panel', () => {
    live.day = myDay({ term: null, player: me({ tracked: false, blocks: [] }), blocks: [] });
    show();
    const line = screen.getByText('Class status starts when your coach sets this term’s dates.');
    expect(line.getAttribute('data-ch-code')).toBe('CH-12873');
    expect(document.querySelector('.ch-cl-deck')!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('Coaches see')).toBeNull();
    // Sharing is the player's to turn off before the season starts (RD-024 I-21); nothing that needs a term is offered.
    expect(screen.getAllByRole('switch').map((x) => x.getAttribute('aria-label') ?? x.id)).toHaveLength(1);
    expect(screen.getByRole('switch', { name: 'Share class status with coaches' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /No class today/ })).toBeNull();
  });

  it('CH-12270 a read that failed says so, with Try again', async () => {
    live.day = null;
    live.status = 'error';
    show();
    await expectCode('CH-12270', /Class status didn’t load/);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(live.refetch).toHaveBeenCalled();
  });

  it('is an empty busy card while loading, and nothing at all when the RPC is not there yet', () => {
    live.day = null;
    live.status = 'loading';
    const first = show();
    expect(panel()!.getAttribute('aria-busy')).toBe('true');
    first.view.unmount();
    live.status = 'ready';
    show();
    expect(panel()).toBeNull();
  });
});

describe('The sharing switch', () => {
  it('turning it off writes at once, refreshes the day, and offers Undo', async () => {
    const { status } = show();
    await userEvent.click(within(panel()!).getByRole('switch', { name: 'Share class status with coaches' }));
    await waitFor(() => expect(status.setShare).toHaveBeenCalledWith(false));
    // Sharing off ends holds: what is waiting goes out now.
    await waitFor(() => expect(status.deliverNow).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(live.refetchMine).toHaveBeenCalled());
    // Sharing stops the live status only: coaches still read the classes and their times (WHO_SEES_CLASSES), so the toast says so.
    expect(await screen.findByText('Coaches no longer see your class status')).toBeTruthy();
    expect(screen.getByText('They can still see your classes and when they meet.')).toBeTruthy();
    expect(screen.queryByText(/no longer see when/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(status.setShare).toHaveBeenLastCalledWith(true));
  });

  it('CH-12070 a refused write puts the switch back and says so', async () => {
    const { status } = show({ status: statusWrites({ setShare: vi.fn(async () => ({ success: false, error: 'nope' })) }) });
    const sw = within(panel()!).getByRole('switch', { name: 'Share class status with coaches' }) as HTMLInputElement;
    await userEvent.click(sw);
    await expectCode('CH-12070', /Couldn’t stop sharing your class status/);
    await waitFor(() => expect(sw.checked).toBe(true));
    expect(status.setShare).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Coaches no longer see your class status')).toBeNull();
  });
});

describe('Pushes during class', () => {
  const row = () => document.querySelector('[data-ch-code="CH-12271"]') as HTMLElement | null;

  it('CH-12271 says whether pushes are held, and where to change it', () => {
    show();
    expect(row()!.textContent).toContain('Pushes during class');
    const change = within(row()!).getByRole('link', { name: 'Held · Change' });
    expect(change.getAttribute('href')).toBe('/golf/dashboard/settings/notifications');
    expect(within(row()!).queryByRole('button', { name: 'Deliver now' })).toBeNull();
  });

  it('says Not held when the player turned holds off, and Off while sharing is off', () => {
    live.day = myDay({ settings: { shareStatus: true, holdPushes: false } });
    show();
    expect(within(row()!).getByRole('link', { name: 'Not held · Change' })).toBeTruthy();
    cleanup();
    live.day = myDay({ settings: { shareStatus: false, holdPushes: true }, player: me({ tracked: false }) });
    show();
    expect(within(row()!).getByRole('link', { name: 'Off while sharing is off · Change' })).toBeTruthy();
  });

  it('with pushes waiting it counts them; Deliver now sends them, ticks, and reads Delivered', async () => {
    live.day = myDay({ held: { count: 3, releaseAt: z('15:25') } });
    const { status } = show();
    expect(row()!.textContent).toContain('3 updates waiting');
    await userEvent.click(within(row()!).getByRole('button', { name: 'Deliver now' }));
    await waitFor(() => expect(status.deliverNow).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(row()!.textContent).toContain('Delivered'));
    expect(hapticSpy).toHaveBeenCalledWith('success');
    expect(live.refetchMine).toHaveBeenCalled();
    expect(within(row()!).queryByRole('button', { name: 'Deliver now' })).toBeNull();
  });

  it('CH-12077 a refused Deliver now says so and keeps the button', async () => {
    live.day = myDay({ held: { count: 1, releaseAt: z('15:25') } });
    show({ status: statusWrites({ deliverNow: vi.fn(async () => ({ success: false, error: 'nope' })) }) });
    expect(row()!.textContent).toContain('1 update waiting');
    await userEvent.click(within(row()!).getByRole('button', { name: 'Deliver now' }));
    await expectCode('CH-12077', /Couldn’t deliver them/);
    expect(within(row()!).getByRole('button', { name: 'Deliver now' })).toBeTruthy();
  });
});

describe('No class today', () => {
  const open = async () => {
    await userEvent.click(within(panel()!).getByRole('button', { name: /No class today/ }));
    return screen.findByRole('dialog', { name: 'No class today', hidden: true });
  };

  it('lists today’s remaining and current classes, with "All my classes today" chosen', async () => {
    show();
    const dialog = await open();
    expect(within(dialog).getByText('ECON 310')).toBeTruthy();
    expect(within(dialog).getByText('10:10 to 11:25 AM')).toBeTruthy();
    expect(within(dialog).getByText('ENGL 105')).toBeTruthy();
    expect((within(dialog).getByRole('radio', { name: 'All my classes today' }) as HTMLInputElement).checked).toBe(true);
  });

  it('marks every class, then offers Undo, which deletes the rows', async () => {
    const { status } = show();
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark no class' }));
    await waitFor(() => expect(status.markNoClass).toHaveBeenCalledWith({ on: TODAY, classId: null }));
    expect(hapticSpy).toHaveBeenCalledWith('success');
    // "Anything waiting arrives now."
    await waitFor(() => expect(status.deliverNow).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('No classes today')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(status.undoNoClass).toHaveBeenCalledWith(['x1']));
  });

  it('marks one class, and names it', async () => {
    const { status } = show();
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole('radio', { name: /ECON 310/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark no class' }));
    await waitFor(() => expect(status.markNoClass).toHaveBeenCalledWith({ on: TODAY, classId: ECON.id }));
    expect(await screen.findByText('No class today for ECON 310')).toBeTruthy();
  });

  it('CH-12071 a refused write keeps the sheet open and says so; CH-12072 a refused undo says so', async () => {
    const { status } = show({ status: statusWrites({ markNoClass: vi.fn().mockResolvedValueOnce({ success: false, error: 'no' }).mockResolvedValue({ success: true, data: { ids: ['x1'] } }), undoNoClass: vi.fn(async () => ({ success: false, error: 'no' })) }) });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark no class' }));
    await expectCode('CH-12071', /Couldn’t mark no class/);
    expect(screen.getByRole('dialog', { name: 'No class today', hidden: true })).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark no class' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await expectCode('CH-12072', /Couldn’t undo/);
    expect(status.undoNoClass).toHaveBeenCalled();
  });
});

describe('Quiet notices', () => {
  it('CH-12073 tags classes with no term, once the write lands, and a refused tag says so', async () => {
    live.day = myDay({ untaggedClasses: 2 });
    const { status } = show({ status: statusWrites({ tagUntagged: vi.fn().mockResolvedValueOnce({ success: false, error: 'no' }).mockResolvedValue({ success: true }) }) });
    expect(within(panel()!).getByText('2 classes aren’t tagged with a term')).toBeTruthy();
    await userEvent.click(within(panel()!).getByRole('button', { name: 'Tag as Fall 2026' }));
    await expectCode('CH-12073', /Couldn’t tag your classes/);
    await userEvent.click(within(panel()!).getByRole('button', { name: 'Tag as Fall 2026' }));
    await waitFor(() => expect(status.tagUntagged).toHaveBeenLastCalledWith('Fall 2026'));
    await waitFor(() => expect(live.refetchMine).toHaveBeenCalled());
  });

  it('a calendar mismatch re-syncs that class through the calendar sync the page already uses', async () => {
    live.day = myDay({ unusableClasses: [{ classId: ECON.id, reason: 'calendar_mismatch' }] });
    const { writes } = show();
    expect(within(panel()!).getByText('ECON 310’s calendar times don’t match')).toBeTruthy();
    await userEvent.click(within(panel()!).getByRole('button', { name: 'Re-sync' }));
    await waitFor(() => expect(writes.sync).toHaveBeenCalledTimes(1));
    expect((writes.sync as ReturnType<typeof vi.fn>).mock.calls[0]![0].id).toBe(ECON.id);
  });

  it('a class that cannot be used opens its form to fix the times', async () => {
    live.day = myDay({ unusableClasses: [{ classId: STAT.id, reason: 'times' }] });
    show();
    expect(within(panel()!).getByText('STAT 201 isn’t used for class status')).toBeTruthy();
    await userEvent.click(within(panel()!).getByRole('button', { name: 'Fix times' }));
    expect(await screen.findByRole('dialog', { name: 'Edit class', hidden: true })).toBeTruthy();
  });
});

describe('Classes · a class\u2019s sheet with class status on: what a refusal and a limit do', () => {
  beforeEach(() => {
    live.day = myDay();
    live.status = 'ready';
  });
  /** Open ECON 310's sheet from its binder. */
  async function openEcon(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: /^ECON 310/ }));
    return screen.findByRole('dialog', { name: 'ECON 310' });
  }
  const uses = (sheet: HTMLElement) => within(sheet).getByRole('switch', { name: 'Use for class status' });
  /** On, whether the switch is a checkbox or says so with aria-checked. */
  const isOn = (el: HTMLElement) => el.getAttribute('aria-checked') === 'true' || (el as HTMLInputElement).checked === true;
  /** The Add an exam sheet for ECON 310, filled in. */
  async function examSheet(user: ReturnType<typeof userEvent.setup>, times: { start: string; end: string }) {
    const sheet = await openEcon(user);
    await user.click(within(sheet).getByRole('button', { name: 'Add an exam' }));
    const exam = await screen.findByRole('dialog', { name: 'Add an exam' });
    fireEvent.change(within(exam).getByLabelText('Exam date'), { target: { value: '2026-12-14' } });
    fireEvent.change(within(exam).getByLabelText('Exam start'), { target: { value: times.start } });
    fireEvent.change(within(exam).getByLabelText('Exam end'), { target: { value: times.end } });
    return exam;
  }

  it('CH-12074 a refused "Use for class status" says so, changes nothing on the page, and the switch goes back', async () => {
    const user = userEvent.setup();
    const status = statusWrites({ setClassStatusEnabled: vi.fn(async () => ({ success: false })) });
    show({ status });
    const sheet = await openEcon(user);
    expect(isOn(uses(sheet))).toBe(true);
    await user.click(uses(sheet));
    await expectCode('CH-12074', /Couldn’t change class status for this class/);
    expect(code('CH-12074')!.textContent).toMatch(/Nothing was changed\. Try again\./);
    expect(status.setClassStatusEnabled).toHaveBeenCalledWith(ECON.id, false);
    await waitFor(() => expect(isOn(uses(sheet))).toBe(true));
    // Nothing landed, so the day is not read again.
    expect(live.refetchMine).not.toHaveBeenCalled();
  });

  it('CH-12075 a refused exam says so and keeps the sheet open with what was typed; no exam is listed', async () => {
    const user = userEvent.setup();
    const status = statusWrites({ addExam: vi.fn(async () => ({ success: false })) });
    show({ status });
    const exam = await examSheet(user, { start: '09:00', end: '11:00' });
    await user.click(within(exam).getByRole('button', { name: 'Add exam' }));
    await expectCode('CH-12075', /Couldn’t add the exam/);
    expect(code('CH-12075')!.textContent).toMatch(/Nothing was changed\. Try again\./);
    expect(status.addExam).toHaveBeenCalledWith({ id: expect.any(String), on: '2026-12-14', start: '09:00', end: '11:00', label: 'ECON 310 exam' });
    expect(exam.hasAttribute('open')).toBe(true);
    expect((within(exam).getByLabelText('Exam date') as HTMLInputElement).value).toBe('2026-12-14');
    expect((within(exam).getByLabelText('Exam end') as HTMLInputElement).value).toBe('11:00');
    expect(screen.queryByRole('list', { name: 'Exams' })).toBeNull();
  });

  it('CH-12171 an exam longer than 4 hours is refused beside its end time and nothing is sent; exactly 4 hours is taken', async () => {
    const user = userEvent.setup();
    const status = statusWrites();
    show({ status });
    const exam = await examSheet(user, { start: '09:00', end: '13:01' });
    // Nothing is said until Add exam is pressed.
    expect(code('CH-12171')).toBeNull();
    await user.click(within(exam).getByRole('button', { name: 'Add exam' }));
    await expectCode('CH-12171', /Exams can be up to 4 hours\./);
    expect(code('CH-12171')!.getAttribute('role')).toBe('alert');
    expect(status.addExam).not.toHaveBeenCalled();
    fireEvent.change(within(exam).getByLabelText('Exam end'), { target: { value: '13:00' } });
    await waitFor(() => expect(code('CH-12171')).toBeNull());
    await user.click(within(exam).getByRole('button', { name: 'Add exam' }));
    await waitFor(() => expect(status.addExam).toHaveBeenCalledWith({ id: expect.any(String), on: '2026-12-14', start: '09:00', end: '13:00', label: 'ECON 310 exam' }));
  });
});
