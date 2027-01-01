import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What Classes (P012) does that a change of look must not lose, written against the page as it stood on 30 December 2026:
 * every control by its id at both widths, what a class's sheet says, and what its exam and no-class sheets send.
 */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/classes' }));
vi.mock('@/app/golf/actions/calendar-sync', () => ({}));
vi.mock('@/app/golf/actions/schedule-image', () => ({}));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
const live = vi.hoisted(() => ({ day: null as import('@/lib/golf/class-day-shape').ChMyClassDay | null, now: 0 }));
vi.mock('../lib/use-class-day', () => ({
  useMyClassDay: (o: { enabled?: boolean } = {}) => ({ day: o.enabled === false ? null : live.day, status: 'ready', now: live.now, refetch: vi.fn() }),
  refetchMyClassDay: vi.fn(async () => {}),
}));
vi.mock('../ui/DateField', () => ({ DateField: ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} /> }));
vi.mock('../ui/TimeField', () => ({ TimeField: ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} /> }));
import './dialog-polyfill';
import type { ChClassesPage } from '../data/classes-shape';
import { PREVIEW_CLASSES, PREVIEW_CLASSES_FAILED } from '../preview/fixtures-classes';
import type { ChClassStatusWrites, ChExam } from '../screens/classes/class-status-writes';
import { ClassesView } from '../screens/classes/ClassesView';
import type { ChClassesWrites } from '../screens/classes/writes';
import { ToastProvider } from '../ui/Toast';

const EXAM: ChExam = { id: 'x1', on: '2026-10-20', start: '09:00', end: '11:00', label: 'STAT 201 exam' };
function show(data: ChClassesPage = PREVIEW_CLASSES, exams: ChExam[] = [EXAM]) {
  const writes = { save: vi.fn(), remove: vi.fn(), removeAll: vi.fn(), sync: vi.fn(async () => ({ success: true })), importRows: vi.fn(), read: vi.fn() } as unknown as ChClassesWrites;
  const status = {
    markNoClass: vi.fn(async () => ({ success: true, data: { ids: ['n1'] } })),
    deliverNow: vi.fn(async () => ({ success: true })),
    loadExams: vi.fn(async () => [...exams]),
    addExam: vi.fn(async () => ({ success: true, data: { id: 'x2' } })),
    removeExam: vi.fn(async () => ({ success: true })),
  } as unknown as ChClassStatusWrites;
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <ClassesView data={data} writes={writes} statusWrites={status} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return { writes, status };
}
const controls = () => [...new Set([...document.querySelectorAll('main [data-ctl^="CTL-P012-"]')].map((n) => n.getAttribute('data-ctl')!.slice(-3)))].sort();

const realMatchMedia = window.matchMedia;
const onPhone = () => {
  window.matchMedia = ((q: string) => ({ matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)', media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as never;
};
beforeEach(() => {
  live.now = Date.parse('2026-10-14T14:30:00Z');
  live.day = {
    on: '2026-10-14',
    teamId: 't1',
    teamTimeZone: 'America/New_York',
    classTimeZone: 'America/New_York',
    term: { id: 't', label: 'Fall 2026', classesStart: '2026-08-24', classesEnd: '2026-12-11', examsEnd: '2026-12-18', timeZone: 'America/New_York', phase: 'classes' },
    settings: { shareStatus: true, holdPushes: true },
    player: { playerId: 'p1', firstName: 'Jonah', lastName: 'Okafor', avatarUrl: null, tracked: true, holds: true, onCourse: false, offToday: false, away: null, blocks: [] },
    blocks: [],
    untaggedClasses: 0,
    unusableClasses: [],
    held: null,
    fetchedAt: live.now,
  };
});
afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
});

describe('Classes keeps every control', () => {
  it('desktop: the head’s two, the overlap key, the cards, More, and the status card’s', () => {
    show();
    expect(controls()).toEqual(expect.arrayContaining(['017', '019', '021', '023', '024', '065']));
  });
  it('phone: Today’s rows open their class', () => {
    onPhone();
    show();
    expect(controls()).toEqual(expect.arrayContaining(['017', '019', '020', '021', '065']));
  });
  it('a failed read keeps the head and offers Try again', () => {
    show(PREVIEW_CLASSES_FAILED);
    expect(controls()).toEqual(expect.arrayContaining(['023', '024']));
    expect(within(document.querySelector('[data-ch-code="CH-12201"]') as HTMLElement).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('A class’s sheet', () => {
  const openStat = async () => {
    await userEvent.click(screen.getAllByRole('button', { name: /^STAT 201/ })[0]!);
    return within(await screen.findByRole('dialog', { name: 'STAT 201' }));
  };
  it('says when, at what time, where and for how many credits, and lists this week’s meetings', async () => {
    show();
    const sheet = await openStat();
    const facts = Object.fromEntries([...document.querySelectorAll('.ch-cl-facts > div')].map((d) => [d.querySelector('dt')!.textContent, d.querySelector('dd')!.textContent]));
    expect(facts).toMatchObject({ Meets: expect.stringMatching(/Tue.*Thu/), Time: '9:00–10:15 AM', Room: 'Hanes Hall 120', Credits: '3' });
    expect(sheet.getByText('2 meetings')).toBeTruthy();
    expect(sheet.getByText('Tue, Oct 13')).toBeTruthy();
    expect(sheet.getByText('Thu, Oct 15')).toBeTruthy();
    // Over them, the next one and how many are left.
    expect(document.querySelector('.ch-cl-dhero__next')!.textContent).toMatch(/^Next Thu, Oct 15 9:00 AM Meetings left \d+$/);
  });
  it('an exam is added with what was typed, and one is removed only after asking', async () => {
    const { status } = show();
    await openStat();
    await userEvent.click(await screen.findByRole('button', { name: /^Remove STAT 201 exam/ }));
    const ask = within(await screen.findByRole('dialog', { name: 'Remove this exam?' }));
    expect(status.removeExam).not.toHaveBeenCalled();
    await userEvent.click(ask.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(status.removeExam).toHaveBeenCalledWith('x1'));
    await userEvent.click(await screen.findByRole('button', { name: 'Add an exam' }));
    const form = within(await screen.findByRole('dialog', { name: 'Add an exam' }));
    const type = async (name: string, v: string) => userEvent.type(form.getByLabelText(name), v);
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(form.getByLabelText('Exam date'), { target: { value: '2026-12-14' } });
    fireEvent.change(form.getByLabelText('Exam start'), { target: { value: '09:00' } });
    fireEvent.change(form.getByLabelText('Exam end'), { target: { value: '10:20' } });
    await type('Name', ' 2');
    await userEvent.dblClick(form.getByRole('button', { name: 'Add exam' }));
    await waitFor(() => expect(status.addExam).toHaveBeenCalledTimes(1));
    expect(status.addExam).toHaveBeenCalledWith({ id: expect.any(String), on: '2026-12-14', start: '09:00', end: '10:20', label: 'STAT 201 exam 2' });
  });
});

describe('No class today', () => {
  it('marks the whole day once, however often it is pressed', async () => {
    const { status } = show();
    await userEvent.click(screen.getByRole('button', { name: 'No class today' }));
    await userEvent.dblClick(within(await screen.findByRole('dialog', { name: 'No class today' })).getByRole('button', { name: 'Mark no class' }));
    await waitFor(() => expect(status.markNoClass).toHaveBeenCalledTimes(1));
    expect(status.markNoClass).toHaveBeenCalledWith({ on: '2026-10-14', classId: null });
  });
});
