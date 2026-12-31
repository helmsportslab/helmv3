import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** What walking Classes in the real app found (full check, 31 Dec 2026), each as the person met it. */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/classes' }));
vi.mock('@/app/golf/actions/calendar-sync', () => ({}));
vi.mock('@/app/golf/actions/schedule-image', () => ({}));
vi.mock('@/app/golf/actions/class-status', () => ({ saveTeamTerm: vi.fn(), addTeamBreak: vi.fn(), removeTeamBreak: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
const breaks = vi.hoisted(() => ({ rows: [] as Array<{ id: string; startsOn: string; endsOn: string; label: string | null }> }));
vi.mock('../data/class-day', async (real) => ({ ...(await real<object>()), loadTeamBreaks: vi.fn(async () => breaks.rows), loadTeamTerms: vi.fn(async () => []) }));
vi.mock('../lib/use-class-day', () => ({ useMyClassDay: () => ({ day: null, status: 'ready', now: 0, refetch: vi.fn() }), refetchMyClassDay: vi.fn(async () => {}), refetchTeamClassDay: vi.fn(async () => {}) }));
import './dialog-polyfill';
import { classNameOf, checkRows, inOwnTerm, splitByTerm, termNamer, termOn, termOptions, toImportRow, type ChClass, type ChClassesPage, type ChClassInput, type ChClassRow, type ChImportRow } from '../data/classes-shape';
import { PREVIEW_CLASSES } from '../preview/fixtures-classes';
import { refetchMyClassDay } from '../lib/use-class-day';
import { ClassesView } from '../screens/classes/ClassesView';
import { ExamSheet } from '../screens/classes/ExamSheet';
import { noteOwn, OWN_CHANGE_MS, withOwnChanges, type OwnChanges } from '../screens/classes/own-changes';
import { readScheduleLive } from '../screens/classes/import-read';
import { TeamBreakSheet } from '../screens/classes/TeamBreakSheet';
import { TermSheet } from '../screens/classes/TermSheet';
import type { ChClassesWrites } from '../screens/classes/writes';
import { ToastProvider } from '../ui/Toast';

beforeEach(() => window.history.replaceState(null, '', '/golf/dashboard/classes'));
afterEach(() => {
  cleanup();
  breaks.rows = [];
});

const rowOf = (id: string, i: ChClassInput): ChClassRow => ({ id, class_name: classNameOf(i.code, i.name), instructor: null, days: i.days, start_time: i.start || null, end_time: i.end || null, building: null, room: null, credits: i.credits, color: null, notes: null, semester: i.semester, created_at: null });
const cls = (over: Partial<ChClass> = {}): ChClass => ({ id: 'a', code: 'STAT 201', name: 'Probability', days: ['M', 'Th'], start: '09:00', end: '10:15', location: null, instructor: null, credits: 3, semester: 'Winter 2027', tone: 'mist', building: null, room: null, color: null, notes: null, createdAt: null, ...over });
const parsed = (code: string, name: string, days: string[], start: string, end: string, semester = ''): ChImportRow =>
  toImportRow({ id: `${code}${days.join('')}`, course_code: code, course_name: name, instructor: '', days, start_time: start, end_time: end, location: '', building: '', room: '', credits: 3, semester });
const shell = (ui: React.ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        {ui}
      </div>
    </ToastProvider>
  </LazyMotion>
);
function show(data: ChClassesPage, over: Partial<Record<keyof ChClassesWrites, unknown>> = {}) {
  const writes = {
    save: vi.fn(async (i: ChClassInput, e: ChClass | null, id: string) => ({ success: true, data: { row: rowOf(e?.id ?? id, i) } })),
    remove: vi.fn(async () => ({ success: true })),
    removeAll: vi.fn(),
    sync: vi.fn(async () => ({ success: true })),
    importRows: vi.fn(async (rows: ChImportRow[]) => ({ success: true, data: { rows: rows.map((r, n) => rowOf(`i${n}`, r)), skipped: [], known: [] } })),
    read: vi.fn(),
    ...over,
  } as unknown as { [K in keyof ChClassesWrites]: ReturnType<typeof vi.fn> };
  render(shell(<ClassesView data={data} writes={writes as unknown as ChClassesWrites} />));
  return writes;
}

/** A college on quarters: its winter runs from January, and the usual dates call those weeks spring. */
const WINTER = [{ label: 'Winter 2027', start: '2027-01-04', end: '2027-03-19', timeZone: null }];
const TODAY = '2027-01-14';
const winter = termOn(TODAY, [], WINTER)!;
const page = (list: ChClass[]): ChClassesPage => ({ ...PREVIEW_CLASSES, todayIso: TODAY, clock: undefined, term: winter, teamTerms: WINTER, offCalendar: [], classes: { list, error: false }, week: { ...PREVIEW_CLASSES.week, events: [] } });
const review = async (rows: ChImportRow[]) => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Import schedule' }));
  await user.click(screen.getByRole('radio', { name: 'Paste text' }));
  fireEvent.change(await screen.findByLabelText('Paste your schedule'), { target: { value: 'a schedule' } });
  await user.click(screen.getByRole('button', { name: 'Read schedule' }));
  const dialog = await screen.findByRole('dialog', { name: 'Review your schedule' });
  await waitFor(() => expect(dialog.querySelectorAll('.ch-cl-rv__r')).toHaveLength(rows.length));
  return { user, dialog };
};

describe('one term under two names', () => {
  it('the calendar reads both as the coach’s term, so the page does too', () => {
    const name = termNamer(winter, WINTER);
    expect(name('Spring 2027')).toBe('Winter 2027');
    expect(name('Fall 2026')).toBe('Fall 2026');
    expect(name('')).toBe('');
    // A spring the coach has saved as its own term is another term.
    const both = [...WINTER, { label: 'Spring 2027', start: '2027-03-29', end: '2027-06-11', timeZone: null }];
    expect(termNamer(winter, both)('Spring 2027')).toBe('Spring 2027');
    // With no dates saved every name stands.
    const usual = termOn('2027-02-01')!;
    expect(termNamer(usual, [])('Winter 2027')).toBe('Winter 2027');
  });
  it('a class stored under the other name is in this term, keeps what is stored, and never renames the page', () => {
    const stored = cls({ semester: 'Spring 2027' });
    const own = inOwnTerm(stored, termNamer(winter, WINTER));
    expect(own).toMatchObject({ semester: 'Winter 2027', storedTerm: 'Spring 2027' });
    expect(splitByTerm([own], winter, WINTER).now).toHaveLength(1);
    expect(termOn(TODAY, ['Spring 2027'], WINTER)!.label).toBe('Winter 2027');
    // In its last weeks a new class has no other term to go to but this one, under its own name.
    expect(termOn('2027-03-10', [], WINTER)!.forNew).toBe('Winter 2027');
  });
  it('the picker offers the terms on either side in the order they run', () => {
    expect(termOptions('Winter 2027', null, WINTER)).toEqual(['Winter 2026', 'Winter 2027', 'Summer 2027', 'Fall 2027', 'Spring 2028']);
    const both = [...WINTER, { label: 'Spring 2027', start: '2027-03-29', end: '2027-06-11', timeZone: null }];
    expect(termOptions('Winter 2027', null, both)).toEqual(['Winter 2026', 'Winter 2027', 'Spring 2027', 'Summer 2027', 'Fall 2027']);
  });
  it('pasted text that names no term leaves it to the page; one that names it keeps it', async () => {
    const line = 'STAT 201\tProbability\tMTh\t9:00AM - 10:15AM\tHanes 120';
    const none = await readScheduleLive({ kind: 'text', text: line });
    const named = await readScheduleLive({ kind: 'text', text: `Fall 2026 Schedule\n${line}` });
    expect(none.ok && none.rows[0]!.semester).toBe('');
    expect(named.ok && named.rows[0]!.semester).toBe('Fall 2026');
  });
  it('an import read as Spring is saved in the coach’s Winter, and one already there is said and not added again', async () => {
    const rows = [parsed('STAT 201', 'Probability', ['M', 'Th'], '09:00', '10:15', 'Spring 2027'), parsed('HIST 128', 'American History', ['T'], '11:00', '12:15', 'Spring 2027')];
    // Stored under the other name, as the reader used to save it.
    const w = show(page([inOwnTerm(cls({ semester: 'Spring 2027' }), termNamer(winter, WINTER))]), { read: vi.fn(async () => ({ ok: true, rows, warnings: [] })) });
    const { user, dialog } = await review(rows);
    expect(within(dialog).getByText(/Already on your schedule\. It won’t be added again/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Import 2 classes' }));
    expect(await screen.findByText('1 class imported')).toBeTruthy();
    expect(w.importRows.mock.calls[0]![0].map((r: ChImportRow) => [r.code, r.semester])).toEqual([['HIST 128', 'Winter 2027']]);
    expect(screen.getByText(/1 already on your schedule and skipped\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Later terms/ })).toBeNull();
  });
});

describe('a class the import left out', () => {
  const lab = parsed('BIOL 101', 'Biology', ['T'], '13:00', '15:00', 'Winter 2027');
  const lecture = cls({ id: 'lec', code: 'BIOL 101', name: 'Biology', days: ['M', 'W', 'F'], start: '10:00', end: '10:50' });
  const known = [rowOf('lec', { ...lab, days: ['M', 'W', 'F'], start: '10:00', end: '10:50' })];

  it('for its name alone is said to be left out, never to be on the schedule', async () => {
    show(page([lecture]), { read: vi.fn(async () => ({ ok: true, rows: [lab], warnings: [] })), importRows: vi.fn(async () => ({ success: true, data: { rows: [], skipped: ['BIOL 101 - Biology'], known } })) });
    const { user, dialog } = await review([lab]);
    await user.click(within(dialog).getByRole('button', { name: 'Import 1 class' }));
    const done = await screen.findByRole('dialog', { name: 'Nothing new to import' });
    expect(within(done).getByText('One class wasn’t added')).toBeTruthy();
    expect(within(done).getByText(/BIOL 101, Tue wasn’t added, because a class with the same name is already saved\. Use Add class for it\./)).toBeTruthy();
    await waitFor(() => expect(within(done).queryByText(/Already on your schedule/)).toBeNull());
    expect(within(done).queryByText('Saved to your schedule')).toBeNull();
  });
  it('checkRows still says the same meeting is there', () => {
    expect(checkRows([{ ...lab, days: ['M', 'W', 'F'], start: '10:00', end: '10:50' }], '12', [lecture], 'Winter 2027').size).toBe(1);
  });
});

describe('the link that adds a class', () => {
  it('?new=1 is gone from the address once its form is closed, so a reload shows the page', async () => {
    window.history.replaceState(null, '', '/golf/dashboard/classes?new=1');
    const back = vi.spyOn(window.history, 'back');
    show(page([cls()]));
    const form = await screen.findByRole('dialog', { name: 'Add a class' });
    expect(back).not.toHaveBeenCalled();
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(back).toHaveBeenCalled());
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(screen.queryByRole('dialog', { name: 'Add a class' })).toBeNull();
    back.mockRestore();
  });
});

describe('a page answer read before a write finished', () => {
  /** The live page: a calendar write answers with the page as it was read while that write ran. */
  function live(start: ChClass[], over: (send: (list: ChClass[]) => void) => Partial<ChClassesWrites>) {
    let send: (list: ChClass[]) => void = () => {};
    const writes = {
      save: async (i: ChClassInput, e: ChClass | null, id: string) => ({ success: true, data: { row: rowOf(e?.id ?? id, i) } }),
      sync: async () => ({ success: true }),
      ...over((l) => send(l)),
    } as unknown as ChClassesWrites;
    function Live() {
      const [data, setData] = useState(page(start));
      send = (list) => setData((d) => ({ ...d, classes: { list, error: false } }));
      return <ClassesView data={data} writes={writes} />;
    }
    render(shell(<Live />));
    return (list: ChClass[]) => act(() => send(list));
  }

  it('never brings a removed class back', async () => {
    const user = userEvent.setup();
    const both = [cls(), cls({ id: 'b', code: 'ART 100', name: 'Drawing' })];
    const answer = live(both, () => ({ remove: async () => ({ success: true }) }));
    await user.click(document.querySelector<HTMLElement>('[data-class-card="b"]')!);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));
    await user.click(await screen.findByRole('button', { name: 'Remove class' }));
    await waitFor(() => expect(document.querySelector('[data-class-card="b"]:not([data-leaving])')).toBeNull());
    answer(both.map((c) => ({ ...c })));
    await waitFor(() => expect(document.querySelector('[data-class-card="a"]')).not.toBeNull());
    expect(document.querySelector('[data-class-card="b"]:not([data-leaving])')).toBeNull();
  });

  it('keeps what was just saved here, and takes the server’s word again later', () => {
    const written: OwnChanges = new Map();
    const old = cls();
    noteOwn(written, [['a', cls({ start: '11:00', end: '12:15' })], ['n', cls({ id: 'n', code: 'NEW 1' })], ['gone', null]], 1_000);
    const soon = withOwnChanges([old, cls({ id: 'gone' })], written, 2_000);
    expect(soon.map((c) => [c.id, c.start]).sort()).toEqual([['a', '11:00'], ['n', '09:00']]);
    const later = withOwnChanges([old, cls({ id: 'gone' })], written, 1_000 + OWN_CHANGE_MS);
    expect(later.map((c) => [c.id, c.start])).toEqual([['a', '09:00']]);
    const list = [old];
    expect(withOwnChanges(list, new Map())).toBe(list);
  });
});

describe('the class status card follows the classes', () => {
  const asked = vi.mocked(refetchMyClassDay);
  it('is read again when a class is removed', async () => {
    const user = userEvent.setup();
    asked.mockClear();
    show(page([cls()]));
    expect(asked).not.toHaveBeenCalled();
    await user.click(document.querySelector<HTMLElement>('[data-class-card]')!);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }));
    await user.click(await screen.findByRole('button', { name: 'Remove class' }));
    await waitFor(() => expect(asked).toHaveBeenCalled());
  });

  it('is read again once a class has reached the calendar, after any read already on its way', async () => {
    const user = userEvent.setup();
    const sync = vi.fn(async () => ({ success: true }));
    asked.mockClear();
    show({ ...page([cls()]), offCalendar: ['a'] }, { sync });
    await user.click(screen.getByRole('button', { name: /Retry sync/ }));
    await waitFor(() => expect(sync).toHaveBeenCalled());
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(2));
  });
});

describe('focus after a sheet that has gone', () => {
  it('a removed class hands it to the key that adds one', async () => {
    show(page([cls()]));
    await userEvent.click(screen.getAllByRole('button', { name: /^STAT 201/ })[0]!);
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'STAT 201' })).getByRole('button', { name: 'Remove' }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Remove this class?' })).getByRole('button', { name: 'Remove class' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
  });
  it('Keep it hands it to that class’s card', async () => {
    show(page([cls()]));
    await userEvent.click(screen.getAllByRole('button', { name: /^STAT 201/ })[0]!);
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'STAT 201' })).getByRole('button', { name: 'Remove' }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Remove this class?' })).getByRole('button', { name: 'Keep it' }));
    await waitFor(() => expect(document.activeElement?.getAttribute('data-class-card')).toBe('a'));
  });
  it('the break list closed after a break was removed hands it to what opened it', async () => {
    breaks.rows = [{ id: 'b1', startsOn: '2027-02-01', endsOn: '2027-02-02', label: 'Ski break' }];
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            School calendar
          </button>
          <TeamBreakSheet open={open} onClose={() => setOpen(false)} teamId="t" today={TODAY} />
        </>
      );
    }
    render(shell(<Host />));
    const opener = screen.getByRole('button', { name: 'School calendar' });
    await userEvent.click(opener);
    await userEvent.click(await screen.findByRole('button', { name: /^Remove Ski break/ }));
    breaks.rows = [];
    await userEvent.click(await screen.findByRole('button', { name: 'Remove break' }));
    const list = await screen.findByRole('dialog', { name: 'Mark a day with no classes' });
    await userEvent.click(within(list).getAllByRole('button', { name: 'Close' })[0]!);
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe('a refused save shows its reason at the field', () => {
  const nextTo = (alert: HTMLElement) => alert.closest('.ch-field, .ch-ca-2');
  it('the term’s dates', async () => {
    const term = { id: 't1', label: 'Winter 2027', classesStart: '2027-01-04', classesEnd: '2026-12-01', examsEnd: '2027-03-26', timeZone: 'America/New_York' };
    render(shell(<TermSheet open onClose={() => {}} teamId="t" editing={term as never} others={[]} label={null} teamTimeZone="America/New_York" classTimeZone="America/New_York" today={TODAY} />));
    await userEvent.click(screen.getByRole('button', { name: 'Save dates' }));
    const alert = await screen.findByRole('alert');
    const field = screen.getByLabelText('Last day of classes');
    expect(nextTo(alert)?.contains(field)).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(field));
  });
  it('the exam’s times', async () => {
    const onAdd = vi.fn();
    render(shell(<ExamSheet open onClose={() => {}} c={{ code: 'STAT 201', name: 'Probability' }} term={null} today={TODAY} pending={false} onAdd={onAdd} />));
    fireEvent.change(screen.getByLabelText('Exam date'), { target: { value: '2027-02-02' } });
    fireEvent.change(screen.getByLabelText('Exam start'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('Exam end'), { target: { value: '15:00' } });
    await act(async () => fireEvent.submit(document.querySelector('form.ch-ca-form')!));
    expect(onAdd).not.toHaveBeenCalled();
    expect(nextTo(await screen.findByRole('alert'))?.contains(screen.getByLabelText('Exam end'))).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Exam end')));
  });
});
