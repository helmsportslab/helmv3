import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** The faults of RD-024 on Classes that a player meets, each as they would meet it. The days a class meets are in classes-dates.test. */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/classes' }));
vi.mock('@/app/golf/actions/calendar-sync', () => ({}));
vi.mock('@/app/golf/actions/schedule-image', () => ({}));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
const live = vi.hoisted(() => ({ day: null as import('@/lib/golf/class-day-shape').ChMyClassDay | null }));
vi.mock('../lib/use-class-day', () => ({ useMyClassDay: () => ({ day: live.day, status: 'ready', now: Date.parse('2026-10-14T14:30:00Z'), refetch: vi.fn() }), refetchMyClassDay: vi.fn(async () => {}) }));
import './dialog-polyfill';
import { checkRows, importKey, toImportRow, type ChClass, type ChClassesPage, type ChClassInput, type ChClassRow, type ChImportRow } from '../data/classes-shape';
import { PREVIEW_CLASSES, PREVIEW_CLASSES_EMPTY, PREVIEW_PARSED } from '../preview/fixtures-classes';
import type { ChClassStatusWrites, ChExam } from '../screens/classes/class-status-writes';
import { ClassesView } from '../screens/classes/ClassesView';
import { examLabelFor, examsOfClass, examsOfNoClass, validateExam } from '../screens/classes/exam-form';
import { tagTerm } from '../screens/classes/panel-model';
import type { ChClassesWrites } from '../screens/classes/writes';
import { ToastProvider } from '../ui/Toast';

afterEach(() => {
  cleanup();
  live.day = null;
});
const rowOf = (id: string, i: ChClassInput): ChClassRow => ({ id, class_name: `${i.code} - ${i.name}`, instructor: null, days: i.days, start_time: i.start || null, end_time: i.end || null, building: null, room: null, credits: i.credits, color: null, notes: i.notes || null, semester: i.semester, created_at: null });
function show(data: ChClassesPage = PREVIEW_CLASSES, over: Partial<ChClassesWrites> = {}, status?: Partial<ChClassStatusWrites>) {
  const writes = {
    save: vi.fn(async (i: ChClassInput, e: ChClass | null, id: string) => ({ success: true, data: { row: rowOf(e?.id ?? id, i) } })),
    remove: vi.fn(),
    removeAll: vi.fn(),
    sync: vi.fn(async () => ({ success: true })),
    importRows: vi.fn(async (rows: ChImportRow[]) => ({ success: true, data: { rows: rows.map((r, n) => rowOf(`i${n}`, r)), skipped: [] } })),
    read: vi.fn(async () => ({ ok: true, rows: PREVIEW_PARSED.map(toImportRow), warnings: [] })),
    ...over,
  } as unknown as ChClassesWrites & { sync: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <ClassesView data={data} writes={writes} statusWrites={status ? ({ loadExams: vi.fn(async () => []), ...status } as ChClassStatusWrites) : undefined} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return writes;
}
const TERM = { id: 't', label: 'Fall 2026', classesStart: '2026-08-24', classesEnd: '2026-12-11', examsEnd: '2026-12-18', timeZone: 'America/New_York', phase: 'classes' as const };
const myDay = (over: object = {}) =>
  ({ on: '2026-10-14', teamId: 't1', teamTimeZone: 'America/New_York', classTimeZone: 'America/New_York', term: TERM, settings: { shareStatus: true, holdPushes: true }, player: null, blocks: [], untaggedClasses: 0, unusableClasses: [], held: null, fetchedAt: 0, ...over }) as never;
const STAT = PREVIEW_CLASSES.classes.list.find((c) => c.code === 'STAT 201')!;
const openStat = async () => {
  await userEvent.click(screen.getAllByRole('button', { name: /^STAT 201/ })[0]!);
  return screen.findByRole('dialog', { name: 'STAT 201' });
};
const editStart = async (value: string) => {
  await openStat();
  await userEvent.click(screen.getByRole('button', { name: 'Edit class' }));
  const form = within(await screen.findByRole('dialog', { name: 'Edit class' }));
  fireEvent.change(form.getByLabelText('Starts'), { target: { value } });
  return form;
};

describe('I-11 the calendar keeps the meetings already held', () => {
  it('Re-sync starts today, even after an edit that changed the whole term', async () => {
    live.day = myDay({ unusableClasses: [{ classId: STAT.id, reason: 'calendar_mismatch' }] });
    const w = show(PREVIEW_CLASSES, {}, {});
    await userEvent.click(screen.getByRole('button', { name: 'Re-sync' }));
    await waitFor(() => expect(w.sync).toHaveBeenLastCalledWith(expect.objectContaining({ id: STAT.id }), { keepBefore: '2026-10-14' }));
    const form = await editStart('09:05');
    await userEvent.click(form.getByRole('radio', { name: /Whole term/ }));
    await userEvent.click(form.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(2));
    expect(w.sync.mock.calls[1]![1]).toBeUndefined();
    await waitFor(() => expect((screen.getByRole('button', { name: 'More for your classes' }) as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(screen.getByRole('button', { name: 'Re-sync' }));
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(3));
    expect(w.sync.mock.calls[2]![1]).toEqual({ keepBefore: '2026-10-14' });
  });
  it('a second edit after a sync that failed still asks, and still starts today', async () => {
    const w = show(PREVIEW_CLASSES, { sync: vi.fn(async () => ({ success: false, error: 'down' })) as never });
    for (const [n, at] of [[1, '09:05'], [2, '09:10']] as const) {
      const form = await editStart(at);
      expect(form.getByRole('radio', { name: /From today/ })).toBeTruthy();
      await userEvent.click(form.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(n));
      expect(w.sync.mock.calls[n - 1]![1]).toEqual({ keepBefore: '2026-10-14' });
      await waitFor(() => expect((screen.getByRole('button', { name: 'More for your classes' }) as HTMLButtonElement).disabled).toBe(false));
    }
  });
  it('a whole-term change that hasn’t reached the calendar stays one after another edit', async () => {
    const w = show(PREVIEW_CLASSES, { sync: vi.fn(async () => ({ success: false, error: 'down' })) as never });
    const first = await editStart('09:05');
    await userEvent.click(first.getByRole('radio', { name: /Whole term/ }));
    await userEvent.click(first.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(1));
    await waitFor(() => expect((screen.getByRole('button', { name: 'More for your classes' }) as HTMLButtonElement).disabled).toBe(false));
    await openStat();
    await userEvent.click(screen.getByRole('button', { name: 'Edit class' }));
    const form = within(await screen.findByRole('dialog', { name: 'Edit class' }));
    fireEvent.change(form.getByLabelText(/^Room/), { target: { value: '99' } });
    await userEvent.click(form.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(2));
    expect(w.sync.mock.calls[1]![1]).toBeUndefined();
  });
  it('a sync of an older version that lands late doesn’t clear the newer one’s flag', async () => {
    let land!: (v: unknown) => void;
    const w = show(PREVIEW_CLASSES, { sync: vi.fn(() => new Promise((r) => (land = r))) as never });
    for (const at of ['09:05', '09:10']) await userEvent.click((await editStart(at)).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(w.save).toHaveBeenCalledTimes(2));
    expect(w.sync).toHaveBeenCalledTimes(1);
    land({ success: true });
    const retry = await screen.findByRole('button', { name: 'Retry sync' });
    await userEvent.click(retry);
    await waitFor(() => expect(w.sync).toHaveBeenCalledTimes(2));
    expect(w.sync.mock.calls[1]![0]).toMatchObject({ start: '09:10' });
    expect(w.sync.mock.calls[1]![1]).toEqual({ keepBefore: '2026-10-14' });
  });
  it('a class that never reached the calendar takes its whole term', async () => {
    const w = show({ ...PREVIEW_CLASSES, offCalendar: [STAT.id] });
    await userEvent.click(screen.getByRole('button', { name: 'Retry sync' }));
    await waitFor(() => expect(w.sync).toHaveBeenCalled());
    expect(w.sync.mock.calls[0]![1]).toBeUndefined();
  });
});

describe('I-15 a class saved with no term', () => {
  it('is edited in this term, late in the term too, when new classes go in the next one', async () => {
    const w = show({ ...PREVIEW_CLASSES, term: { ...PREVIEW_CLASSES.term, forNew: 'Spring 2027' }, classes: { list: PREVIEW_CLASSES.classes.list.map((c) => (c.id === STAT.id ? { ...c, semester: null } : c)), error: false } });
    const form = await editStart('09:05');
    await userEvent.click(form.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(w.save).toHaveBeenCalled());
    expect((w.save.mock.calls[0]![0] as ChClassInput).semester).toBe('Fall 2026');
    // Gaining its term's name is not a change of term: the meetings already held stay.
    await waitFor(() => expect(w.sync).toHaveBeenCalled());
    expect(w.sync.mock.calls[0]![1]).toEqual({ keepBefore: '2026-10-14' });
  });
});

describe('I-1 two classes with one name', () => {
  const lab = { days: ['F'], start: '14:00', end: '15:50' };
  it('are two when they meet at different times, however the database writes the time', () => {
    const lecture = importKey('CHEM 101 - Chemistry', 'Fall 2026', { days: ['W', 'M'], start: '09:00', end: '09:50' });
    expect(importKey('CHEM 101 - Chemistry', 'Fall 2026', { days: ['M', 'W'], start: '09:00:00', end: '09:50:00' })).toBe(lecture);
    expect(importKey('CHEM 101 - Chemistry', 'Fall 2026', lab)).not.toBe(lecture);
  });
  it('the review says which row is on the schedule, and which is there at another time', () => {
    const row = toImportRow(PREVIEW_PARSED.find((p) => p.course_code === 'STAT 201')!);
    const at = (r: ChImportRow) => checkRows([{ ...r, semester: 'Fall 2026' }], '12', PREVIEW_CLASSES.classes.list, 'Fall 2026').get(r.key);
    expect(at(row)).toEqual({ text: expect.stringMatching(/won’t be added again/), holds: false, there: true });
    expect(at({ ...row, ...lab })).toEqual({ text: expect.stringMatching(/at another time/), holds: false });
  });
});

describe('exams', () => {
  const exam = (label: string, id = label): ChExam => ({ id, on: '2026-12-14', start: '09:00', end: '11:00', label });
  it('I-7 a name typed over keeps its class, and STAT 20 is not STAT 201', () => {
    const stat = { code: 'STAT 201', name: 'Probability' };
    expect(examLabelFor('Midterm', stat)).toBe('STAT 201 Midterm');
    expect(examLabelFor('stat 201 final', stat)).toBe('stat 201 final');
    expect(examsOfClass([exam('STAT 201 exam')], { code: 'STAT 20', name: 'x' })).toEqual([]);
    expect(examsOfNoClass([exam('STAT 201 exam'), exam('Midterm')], [stat]).map((e) => e.id)).toEqual(['Midterm']);
  });
  it('I-19 a day that is over is refused', () => {
    expect(validateExam({ on: '2026-10-13', start: '', end: '', label: '' }, TERM, '2026-10-14')).toMatchObject({ code: 'CH-12173', field: 'on' });
    expect(validateExam({ on: '2026-10-14', start: '', end: '', label: '' }, TERM, '2026-10-14')).toBeNull();
  });
  it('I-17 CH-12210 a list that didn’t load says so, and Try again fills it', async () => {
    live.day = myDay();
    const loadExams = vi.fn<ChClassStatusWrites['loadExams']>(async () => null);
    show(PREVIEW_CLASSES, {}, { loadExams });
    const sheet = within(await openStat());
    expect(await sheet.findByText('Your exams didn’t load')).toBeTruthy();
    expect(document.querySelector('[data-ch-code="CH-12210"]')).not.toBeNull();
    loadExams.mockResolvedValue([exam('STAT 201 exam')]);
    await userEvent.click(sheet.getByRole('button', { name: 'Try again' }));
    expect(await sheet.findByRole('button', { name: /^Remove STAT 201 exam/ })).toBeTruthy();
    expect(sheet.queryByText('Your exams didn’t load')).toBeNull();
  });
  it('I-7 goes to the class whose code fits best, not to every class it begins with', () => {
    const bio = { code: 'BIO', name: 'Biology' };
    const lab = { code: 'BIO LAB', name: 'Biology lab' };
    expect(examsOfClass([exam('BIO LAB exam')], bio, [bio, lab])).toEqual([]);
    expect(examsOfClass([exam('BIO LAB exam')], lab, [bio, lab])).toHaveLength(1);
    expect(examsOfClass([exam('BIO exam')], bio, [bio, lab])).toHaveLength(1);
  });
  it('I-17 the status card says so too when the exams didn’t load', async () => {
    live.day = myDay();
    const loadExams = vi.fn<ChClassStatusWrites['loadExams']>(async () => null);
    show(PREVIEW_CLASSES, {}, { loadExams });
    const card = within(screen.getByRole('region', { name: 'Class status' }));
    expect(await card.findByText('Your exams didn’t load')).toBeTruthy();
    loadExams.mockResolvedValue([]);
    await userEvent.click(card.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(card.queryByText('Your exams didn’t load')).toBeNull());
  });
  it('I-7 an exam no class claims is listed in the status card, where it can be removed', async () => {
    live.day = myDay();
    const removeExam = vi.fn(async () => ({ success: true }));
    show(PREVIEW_CLASSES, {}, { loadExams: async () => [exam('Midterm', 'm')], removeExam });
    await userEvent.click(await screen.findByRole('button', { name: /^Remove Midterm/ }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Remove this exam?' })).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(removeExam).toHaveBeenCalledWith('m'));
  });
});

describe('the rest', () => {
  it('I-12 only travel wears the bus; anything else goes by its own name', async () => {
    const practice = { ...PREVIEW_CLASSES.week.events[0]!, id: 'p', title: 'Early lift', type: 'practice', startDate: '2026-10-13', endDate: '2026-10-13', startMin: 540, endMin: 600 };
    show({ ...PREVIEW_CLASSES, week: { ...PREVIEW_CLASSES.week, events: [practice] } });
    const sheet = within(await openStat());
    expect(sheet.getByText('Early lift')).toBeTruthy();
    expect(sheet.queryByText('Travel')).toBeNull();
  });
  it('I-24 a class’s notes are on its sheet', async () => {
    show({ ...PREVIEW_CLASSES, classes: { list: PREVIEW_CLASSES.classes.list.map((c) => ({ ...c, notes: 'Bring a calculator' })), error: false } });
    expect(within(await openStat()).getByText('Bring a calculator')).toBeTruthy();
  });
  it('I-2 a term name the calendar can’t read is never put on a class', () => {
    const dates = { classesStart: '2026-08-24', classesEnd: '2026-12-11' };
    // In exam weeks the page is already on the next term; the class goes in the one it is in.
    expect(tagTerm({ label: 'Semester one', ...dates }, 'Spring 2027')).toBe('Fall 2026');
    expect(tagTerm({ label: 'Fall 2026', ...dates }, 'Spring 2027')).toBe('Fall 2026');
  });
  it('I-21 sharing can be turned off before the term is set', async () => {
    live.day = myDay({ term: null });
    const setShare = vi.fn(async () => ({ success: true }));
    show(PREVIEW_CLASSES, {}, { setShare, deliverNow: vi.fn(async () => ({ success: true, data: { released: 0 } })) });
    await userEvent.click(screen.getByRole('switch', { name: 'Share class status with coaches' }));
    await waitFor(() => expect(setShare).toHaveBeenCalledWith(false));
  });
  it('I-4 a sheet for a class whose week is all break lists no meeting', async () => {
    show({ ...PREVIEW_CLASSES, term: { ...PREVIEW_CLASSES.term, breaks: [{ startsOn: '2026-10-12', endsOn: '2026-10-18', label: 'Fall break' }] } });
    const sheet = within(await openStat());
    expect(sheet.getByText('0 meetings')).toBeTruthy();
    expect(sheet.getByText('This class doesn’t meet this week.')).toBeTruthy();
  });
  it('I-17 two failed parts are said once, with one Try again', () => {
    show({ ...PREVIEW_CLASSES, datesError: true, week: { ...PREVIEW_CLASSES.week, events: [], error: true } });
    expect(document.querySelector('[data-ch-code="CH-12209"]')!.textContent).toMatch(/Practice and travel and your team’s term dates and no-class days didn’t load/);
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    cleanup();
    show({ ...PREVIEW_CLASSES, datesError: true });
    expect(document.querySelector('[data-ch-code="CH-12208"]')).toBeTruthy();
  });
  it('an empty page keeps one button of its own, and the head keeps Add class', () => {
    show(PREVIEW_CLASSES_EMPTY);
    expect(within(document.querySelector('[data-ch-code="CH-12301"]') as HTMLElement).getAllByRole('button')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Import schedule' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Add class' })).toBeTruthy();
  });
});
