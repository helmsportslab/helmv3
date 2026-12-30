import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), redirect: vi.fn() }));
vi.mock('../../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../../../routes/team', () => ({ resolveClubhouseTeam: vi.fn() }));
const ok = vi.hoisted(() => vi.fn(() => Promise.resolve({ success: true, data: [] })));
const mark = vi.hoisted(() => vi.fn());
const report = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: ok, updateGolfEvent: ok, deleteGolfEvent: ok, respondToEvent: ok }));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({ addCoachBlockedTime: ok, deleteCoachBlockedTime: ok }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: ok, deleteRecurringEvent: ok, editRecurringEvent: ok }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: ok, createCalendarFeed: ok, regenerateCalendarFeed: ok, deleteCalendarFeed: ok }));
vi.mock('@/app/golf/actions/event-documents', () => ({ getEventDocuments: ok, attachDocumentToEvent: ok, detachDocumentFromEvent: ok }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: ok }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: report, markAttendance: mark }));
vi.mock('@/app/golf/actions/travel', () => ({ getItineraryForEvent: () => Promise.resolve({ success: true, data: null }) }));
const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => phone.on }));

import type { ChCalendarData } from '../../../data/calendar';
import { attentionOf } from '../inspector';
import { attendanceOpen, findOverlaps, type ChCalEvent, type ChCalPerson } from '../model';
import { Calendar } from '../Calendar';
import { ToastProvider } from '../../../ui/Toast';
import { PREVIEW_CALENDAR } from '../../../preview/fixtures-calendar';
import '../../../__tests__/dialog-polyfill';

beforeEach(() => {
  mark.mockReset().mockResolvedValue({ success: true });
  report.mockReset().mockResolvedValue({ success: true, data: { attendance: [] } });
});
afterEach(() => {
  cleanup();
  phone.on = false;
});

const DAY = '2026-12-03';
const people: ChCalPerson[] = [
  { id: 'ava', name: 'Ava Brooks', year: 'Jr' },
  { id: 'cole', name: 'Cole Bennett', year: 'So' },
  { id: 'cole2', name: 'Cole Pruitt', year: 'Fr' },
];
const ev = (over: Partial<ChCalEvent> = {}): ChCalEvent => ({
  id: 'prac',
  type: 'practice',
  title: 'Short game',
  date: DAY,
  start: 15,
  end: 17,
  allDay: false,
  location: 'Practice green',
  notes: null,
  recurring: null,
  people: ['ava', 'cole', 'cole2'],
  rsvp: {},
  rsvpRequired: false,
  owner: null,
  busyOnly: false,
  instructor: null,
  pattern: null,
  canEdit: true,
  cancelled: false,
  seriesId: null,
  startIso: '2026-12-03T20:00:00Z',
  span: null,
  ...over,
});
const cls = (id: string, owner: string, start: number, end: number, over: Partial<ChCalEvent> = {}) =>
  ev({ id, type: 'class', title: 'ECON 101', owner, people: [], start, end, location: 'Gardner Hall 008', canEdit: false, ...over });

const page = (events: ChCalEvent[], over: Partial<ChCalendarData> = {}, initial?: string) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        <Calendar frozen data={{ ...PREVIEW_CALENDAR, today: DAY, nowHour: 14.75, anchor: DAY, view: 'day', range: { from: '2026-11-29', to: '2026-12-12' }, people, events, ...over }} initialEvent={initial} />
      </div>
    </ToastProvider>
  </LazyMotion>
);
const mount = (...a: Parameters<typeof page>) => render(page(...a));
const css = readFileSync(join(import.meta.dirname, '../../../styles/calendar.css'), 'utf8');

describe('A reply that is closed is closed on the first draw (CAL-C57)', () => {
  const owed = ev({ rsvpRequired: true, people: ['ava'], rsvp: { ava: 'pending' }, start: 18, end: 19, startIso: '2026-12-03T23:00:00Z', rsvpDeadline: '2026-12-02T17:00:00Z' });
  const player = { role: 'player' as const, viewerPlayerId: 'ava' };
  it('shows no Accept once the deadline has passed, from the server’s own time', () => {
    mount([owed], { ...player, nowMs: Date.parse('2026-12-03T19:45:00Z') }, 'prac');
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });
  it('still offers it before the deadline', () => {
    mount([owed], { ...player, nowMs: Date.parse('2026-12-02T16:00:00Z') }, 'prac');
    expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy();
  });
});

describe('Two events that overlap are both marked (EAR-C32)', () => {
  it('marks both, not only the later one', () => {
    const { container } = mount([ev(), ev({ id: 'meet', type: 'meeting', title: 'Film session', start: 16, end: 18 })]);
    expect(flags(container, 'prac')).toBeGreaterThan(0);
    expect(flags(container, 'meet')).toBeGreaterThan(0);
  });
});
/** How many marks of an overlap this event's block carries, whichever view drew it. */
function flags(root: Element, id: string): number {
  return [...root.querySelectorAll(`[data-ev-id="${id}"]`)].filter((n) => /overlap/i.test(n.textContent ?? '') || /overlap/i.test(n.getAttribute('aria-label') ?? '') || n.querySelector('[aria-label*="verlap"]') != null).length;
}

describe('An overlap on a later day of a run (30 Dec 2026)', () => {
  // A trip from the day before to the day after today: one entry a day, all with one id. Ava's class is on its last day.
  const span = { from: '2026-12-02', to: '2026-12-04', start: 14, end: 12 };
  const day = (date: string, start: number, end: number) => ev({ id: 'trip', title: 'Winter camp', people: ['ava'], date, start, end, span });
  const run = [day('2026-12-02', 14, 24), day('2026-12-03', 0, 24), day('2026-12-04', 0, 12)];
  const late = [...run, cls('c', 'ava', 9, 10, { date: '2026-12-04' })];
  const over = [...run, cls('c', 'ava', 15, 16, { date: '2026-12-02' })];
  const at = (events: ChCalEvent[]) => attentionOf({ now: { date: DAY, hour: 9 }, events, overlaps: findOverlaps(events), role: 'coach', viewerPlayerId: null });

  it('is counted while the run is on, and not once its own day is over', () => {
    expect(at(late).count).toBe(1);
    expect(at(over).count).toBe(0);
  });
  it('opens on the day it happens, and offers no one-day time for the whole run', async () => {
    mount(late, {}, 'trip');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const panel = (await screen.findByText(/would miss 60 minutes/)).closest('.ch-in') as HTMLElement;
    expect(panel.querySelector('.ch-cal-sub')!.textContent).toMatch(/^Fri 4/);
    expect(within(panel).queryByRole('radiogroup', { name: 'Open times' })).toBeNull();
    expect(panel.textContent).toMatch(/runs over several days/);
  });
});

describe('Every overlap can be opened (CAL-C47)', () => {
  const five = [
    ev(),
    ev({ id: 'meet', type: 'meeting', title: 'Film session', start: 9, end: 10 }),
    cls('c1', 'ava', 15.5, 16.5),
    cls('c2', 'cole', 14, 15.5),
    cls('c3', 'cole2', 16, 17.5),
    cls('c4', 'ava', 9.5, 10.5),
    cls('c5', 'cole', 8.5, 9.25),
  ];
  it('lists all five under their events, and a row opens its own', async () => {
    expect(findOverlaps(five)).toHaveLength(5);
    mount(five);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: /^Overlaps · 5/ }));
    const list = await screen.findByRole('region', { name: 'Schedule overlaps' });
    expect(within(list).getAllByRole('button', { name: /overlaps/ })).toHaveLength(5);
    expect(within(list).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Film session', 'Short game']);
    fireEvent.click(within(list).getByRole('button', { name: /Cole P\./ }));
    expect(await screen.findByText(/Cole.*would miss 60 minutes/)).toBeTruthy();
  });
  it('the event names everyone who overlaps it', () => {
    mount(five, {}, 'prac');
    const warn = screen.getByText('Schedule overlap').closest('.ch-cal-warn')!;
    expect(warn.textContent).toMatch(/Ava/);
    expect(warn.textContent).toMatch(/Cole B\./);
    expect(warn.textContent).toMatch(/Cole P\./);
  });
});

describe('Needs attention knows what is over (CAL-C48)', () => {
  const morning = ev({ id: 'am', start: 7, end: 8, rsvpRequired: true, rsvp: { ava: 'pending' }, people: ['ava'] });
  const at = (hour: number, events: ChCalEvent[]) => attentionOf({ now: { date: DAY, hour }, events, overlaps: findOverlaps(events), role: 'coach', viewerPlayerId: null });
  it('at 9 PM a 7 AM event is not waiting, and its overlap is over', () => {
    const events = [morning, cls('c', 'ava', 7.5, 9)];
    expect(at(6, events).count).toBe(2);
    expect(at(21, events).count).toBe(0);
  });
  it('says no classes this week when the team has classes, only none now', () => {
    mount([ev()], { classTerms: { ava: ['Fall 2026'], cole: ['Fall 2026'] } });
    expect(screen.getAllByText('No classes this week').length).toBeGreaterThan(0);
    expect(screen.queryByText('No class schedules added yet')).toBeNull();
  });
  it('counts players from their saved classes, not the days on screen', () => {
    mount([ev(), cls('c', 'ava', 9, 10)], { classTerms: { ava: ['Fall 2026'], cole: ['Fall 2026'] } });
    expect(screen.getAllByText('Class schedules for 2 players').length).toBeGreaterThan(0);
  });
});

describe('One heading in the phone’s sheet (CAL-C66)', () => {
  it('names the event the overlap is about, once', async () => {
    phone.on = true;
    mount([ev(), cls('c', 'ava', 15.5, 16.5)], {}, 'prac');
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    const sheet = (await screen.findByText(/would miss 60 minutes/)).closest('dialog')!;
    expect(within(sheet as HTMLElement).getAllByRole('heading', { level: 2 })[0]!.textContent).toBe('Short game');
  });
  it('hides the panel’s own heading for every kind, and keeps the way back from attendance', () => {
    expect(css).toMatch(/\.ch-calm-sheet \.ch-in__title,?[^{]*\{\s*display: none;/);
    expect(css).not.toMatch(/data-kind='event'\] \.ch-in__title/);
    expect(css).not.toMatch(/\.ch-calm-sheet \.ch-in__up/);
  });
});

describe('The plate says when and where (CAL-C65)', () => {
  it('holds the time and the place', () => {
    const { container } = mount([ev()], {}, 'prac');
    const plate = container.querySelector('.ch-in__plate')!;
    expect(plate.textContent).toMatch(/3:00 – 5:00 PM|3:00–5:00 PM/);
    expect(plate.textContent).toContain('Practice green');
    expect(container.querySelector('.ch-in__facts')?.textContent ?? '').not.toContain('Practice green');
  });
});

describe('The place opens Maps (CAL-C70)', () => {
  it.each(['tournament', 'qualifier', 'travel'] as const)('for a %s, by the address on the event', (type) => {
    mount([ev({ type, location: 'Pinehurst No. 2' })], {}, 'prac');
    const link = screen.getByRole('link', { name: 'Pinehurst No. 2, directions in Maps' });
    expect(link.getAttribute('href')).toBe('https://maps.apple.com/?q=Pinehurst%20No.%202');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });
  it('a place on campus stays text', () => {
    const { container } = mount([ev()], {}, 'prac');
    expect(container.querySelector('.ch-in__plate')!.textContent).toContain('Practice green');
    expect(container.querySelector('.ch-in__plate a')).toBeNull();
  });
});

describe('Attendance is taken when it can be (CAL-C46)', () => {
  it('opens 30 minutes before the start, and stays open after', () => {
    const now = { date: DAY, hour: 14.5 };
    expect(attendanceOpen(ev(), now)).toBe(true);
    expect(attendanceOpen(ev(), { date: DAY, hour: 14.4 })).toBe(false);
    expect(attendanceOpen(ev({ date: '2027-01-03' }), now)).toBe(false);
    expect(attendanceOpen(ev({ date: '2026-12-01' }), now)).toBe(true);
    expect(attendanceOpen(ev({ allDay: true, start: null, end: null }), now)).toBe(true);
  });
  it('an event next week offers none', () => {
    mount([ev({ date: '2026-12-10' })], {}, 'prac');
    expect(screen.getByRole('button', { name: 'Edit event' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Attendance' })).toBeNull();
  });
  it('a second tap on a mark takes it back', async () => {
    mount([ev()], {}, 'prac');
    fireEvent.click(screen.getByRole('button', { name: 'Attendance' }));
    const seg = await screen.findByRole('radiogroup', { name: 'Attendance for Ava Brooks' });
    fireEvent.click(within(seg).getByRole('radio', { name: 'Late' }));
    await waitFor(() => expect(mark).toHaveBeenLastCalledWith('prac', 'ava', 'late'));
    fireEvent.click(within(seg).getByRole('radio', { name: 'Late' }));
    await waitFor(() => expect(mark).toHaveBeenLastCalledWith('prac', 'ava', 'clear'));
    expect(within(seg).getByRole('radio', { name: 'Late' }).getAttribute('aria-checked')).toBe('false');
  });
  it('tells two players with one first name apart', async () => {
    mount([ev()], {}, 'prac');
    fireEvent.click(screen.getByRole('button', { name: 'Attendance' }));
    expect(await screen.findByText('Cole B.')).toBeTruthy();
    expect(screen.getByText('Cole P.')).toBeTruthy();
    expect(screen.getByText('Ava')).toBeTruthy();
  });
});

describe('A busy block is read whole (EAR-C57)', () => {
  it('a press says its name and times in full', async () => {
    mount([ev(), cls('c', 'ava', 15.5, 16.5, { title: 'CHEM 102 lab' })], {}, 'prac');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    fireEvent.click(await screen.findByRole('button', { name: 'CHEM 102 lab, 3:30 PM to 4:30 PM' }));
    expect(screen.getByRole('status', { name: 'Chosen block' }).textContent).toBe('CHEM 102 lab, 3:30 PM to 4:30 PM');
  });
  it('a name too long for its block ends in dots', () => {
    expect(css).toMatch(/\.ch-lane__t \{[^}]*text-overflow: ellipsis/);
  });
});
