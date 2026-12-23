import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

/**
 * Team Hub's summary surfaces ("Next up", docs/clubhouse/team-hub: the tab figures, Home's cards, the coach's task board)
 * and the player's Tasks tab, on the preview fixtures. The rules behind them are pinned in hub-summary.test.ts and
 * hub-tab-logic.test.ts; this is what the page does with them.
 */

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: vi.fn() }));
vi.mock('@/app/golf/actions/announcements', () => ({ createEnrichedAnnouncement: vi.fn(), deleteAnnouncement: vi.fn(), updateAnnouncement: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ createGolfDocument: vi.fn(), deleteGolfDocument: vi.fn(), getPreviewUrl: vi.fn(), uploadGolfDocument: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn(), updateGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/tasks', () => ({ completeTask: vi.fn(), uncompleteTask: vi.fn(), createTask: vi.fn(), deleteTask: vi.fn() }));
vi.mock('@/app/golf/actions/travel', () => ({ createGolfTravelItinerary: vi.fn(), getTravelerClassConflicts: vi.fn(), updateGolfTravelItinerary: vi.fn(), deleteGolfTravelItinerary: vi.fn() }));

import { PREVIEW_HUB_COACH, PREVIEW_HUB_PLAYER } from '../../../preview/fixtures-hub';
import type { ChTeamHub } from '../../../data/hub';
import { ToastProvider } from '../../../ui/Toast';
import { TeamHub, type ChHubTab } from '../TeamHub';
import type { ChHubWrites } from '../writes';
import '../../../__tests__/dialog-polyfill';

const ok = () => Promise.resolve({ success: true });
const writes = (): ChHubWrites =>
  ({
    reply: vi.fn(ok),
    acknowledge: vi.fn(ok),
    completeTask: vi.fn(ok),
    uncompleteTask: vi.fn(ok),
    setTravelers: vi.fn(ok),
    travelerClasses: vi.fn(() => Promise.resolve({ success: true, data: { classes: [], partial: false } })),
    openDocument: vi.fn(ok),
    postAnnouncement: vi.fn(ok),
    editAnnouncement: vi.fn(ok),
    deleteAnnouncement: vi.fn(ok),
    assignTask: vi.fn(ok),
    deleteTask: vi.fn(ok),
    planTrip: vi.fn(ok),
    editTrip: vi.fn(ok),
    deleteTrip: vi.fn(ok),
    uploadDocument: vi.fn(ok),
    editDocument: vi.fn(ok),
    replaceDocument: vi.fn(ok),
    deleteDocument: vi.fn(ok),
  }) as ChHubWrites;

/** `tab: null` opens the page with no `?tab=`, as a link that names only a task does. */
function show(data: ChTeamHub, tab: ChHubTab | null = 'home', w = writes(), extra: { focusTask?: string } = {}) {
  const user = userEvent.setup();
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <TeamHub data={data} writes={w} initialTab={tab ?? undefined} viewerName="Maya Reyes" focusTask={extra.focusTask} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return { user, w };
}

/** What a reader hears: a counting figure (HubFigure) says its final value by name while its digits count up. */
const said = (el: Element) => {
  const c = el.cloneNode(true) as Element;
  c.querySelectorAll('[role="img"]').forEach((i) => i.replaceWith(i.getAttribute('aria-label') ?? ''));
  return c.textContent;
};
const region = (name: string) => screen.getByRole('region', { name });
/** Home's (or Travel's) focal card: the next trip, named by the trip. */
const focal = () => screen.getByText(/^(Next trip|Up next)$/).closest('section')!;

describe('100101 Team Hub · the figures (the strip under the title is gone; SPEC 3.2)', () => {
  // W20 (12 Nov) made the strip's figures a number over its words; "Next up" moves them into Waiting on's first line.
  it('a coach’s figures are Waiting on’s first line: what the team owes, overdue in the warn tone', () => {
    show(PREVIEW_HUB_COACH);
    expect(document.querySelector('.ch-hb-strip')).toBeNull();
    const line = region('Waiting on').querySelector('.ch-hn-sumline')!;
    expect(said(line)).toBe('3 not accepted · 1 post awaiting acknowledgement · 1 task overdue');
    const warn = [...line.querySelectorAll(':scope > span.is-warn')];
    expect(warn.map(said)).toEqual([' · 1 task overdue']);
  });

  it('a read that failed leaves its figure out instead of saying zero, on the tabs and in Waiting on', () => {
    show({ ...PREVIEW_HUB_COACH, tasks: { rows: [], error: true }, announcements: { rows: [], error: true }, rsvps: { rows: [], error: true } });
    expect(screen.getByRole('tab', { name: 'Announcements' }).querySelector('.ch-hb-seg__n')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Tasks' }).querySelector('.ch-hb-seg__n')).toBeNull();
    expect(region('Waiting on').querySelector('.ch-hn-sumline')).toBeNull();
  });

  it('the tab figures are drawn on the tabs and said in the tab’s own name', () => {
    show(PREVIEW_HUB_COACH);
    const tasks = screen.getByRole('tab', { name: 'Tasks 1' });
    expect(tasks.textContent).toBe('Tasks 1');
    expect(tasks.querySelector('.ch-hb-seg__n')?.getAttribute('aria-hidden')).toBeNull();
    expect(tasks.querySelector('.ch-hb-seg__n')?.className).toContain('is-warn');
    cleanup();
    // A player's figures are theirs: posts to acknowledge, tasks still open (warn when one is late).
    show(PREVIEW_HUB_PLAYER);
    expect(screen.getByRole('tab', { name: 'Announcements 1' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Tasks 3' }).querySelector('.ch-hb-seg__n')?.className).toContain('is-warn');
    expect(screen.getByRole('tab', { name: 'Travel' }).querySelector('.ch-hb-seg__n')).toBeNull();
  });
});

describe('100101 Team Hub · Home’s cards', () => {
  it('the focal card counts down to the next trip, pages to the one after, and offers a coach Edit trip', async () => {
    const { user } = show(PREVIEW_HUB_COACH);
    const trip = region('Carolina Fall Invitational');
    expect(trip).toBe(focal());
    expect(within(trip).getByRole('img', { name: '20' })).toBeTruthy();
    expect(within(trip).getByText('days to go')).toBeTruthy();
    expect(within(trip).getByRole('button', { name: 'Edit trip' })).toBeTruthy();
    expect(within(trip).getByRole('button', { name: 'Previous trip' })).toBeDisabled();
    await user.click(within(trip).getByRole('button', { name: 'Next trip' }));
    const later = region('Seahawk Intercollegiate');
    expect(within(later).getByRole('img', { name: '31' })).toBeTruthy();
    expect(within(later).getByText('2 of 2')).toBeTruthy();
    expect(within(later).getByRole('button', { name: 'Next trip' })).toBeDisabled();
  });

  it('says a trip leaving tomorrow in words, not as a figure of one', () => {
    const [first, ...rest] = PREVIEW_HUB_COACH.trips.rows;
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [{ ...first!, inDays: 1 }, ...rest], error: false } });
    expect(within(focal()).getByText('Tomorrow')).toBeTruthy();
    expect(within(focal()).queryByRole('img', { name: '1' })).toBeNull();
    cleanup();
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [{ ...first!, inDays: 0 }, ...rest], error: false } });
    expect(within(focal()).getByText('Today')).toBeTruthy();
    expect(within(focal()).queryByRole('img', { name: '0' })).toBeNull();
  });

  it('with no trip ahead, the focal card is the week’s next event and opens it', () => {
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [], error: false } });
    const next = focal();
    expect(within(next).getByText('Up next')).toBeTruthy();
    expect(within(next).getByText('Short-game block')).toBeTruthy();
    expect(within(next).getByRole('link', { name: 'Open event' }).getAttribute('href')).toMatch(/^\/golf\/dashboard\/calendar\?date=2026-10-14&event=/);
  });

  // GAP-H-04 (15 Nov 2026): the week offered the answer again for the same event the queue asks about. The queue owns
  // the Accept (owner, 2026-12-03: accept, not RSVP); the week says where it stands.
  it('an event that takes replies shows the player’s answer in the week, given in the queue', async () => {
    const { user, w } = show(PREVIEW_HUB_PLAYER);
    const week = region('Next 7 days');
    const dinner = () => [...week.querySelectorAll('.ch-hn-ev')].find((e) => e.textContent?.includes('Team dinner'))!;
    expect(within(week).queryByRole('button', { name: /^Accept/ })).toBeNull();
    expect(dinner().textContent).toContain('Not accepted yet');
    await user.click(within(region('Your queue')).getByRole('button', { name: 'Accept Team dinner' }));
    expect(w.reply).toHaveBeenCalledWith('r2', 'accepted');
    // The week follows the answer given in the queue.
    expect(dinner().textContent).toContain('Accepted');
    expect(dinner().textContent).not.toContain('Not accepted yet');
  });

  it('a player’s queue keeps an answered row in place and counts what is left', async () => {
    const { user, w } = show(PREVIEW_HUB_PLAYER);
    const queue = region('Your queue');
    expect(within(queue).getByText('6 to do')).toBeTruthy();
    const rows = () => [...queue.querySelectorAll('li')].map((li) => li.textContent);
    const before = rows();
    await user.click(within(queue).getByRole('button', { name: 'Post two practice rounds' }));
    expect(w.completeTask).toHaveBeenCalledWith('t2');
    expect(within(queue).getByRole('button', { name: 'Post two practice rounds, done' })).toBeTruthy();
    expect(within(queue).getByText('5 to do')).toBeTruthy();
    expect(rows()).toHaveLength(before.length);
    expect(rows().findIndex((t) => t?.includes('Post two practice rounds'))).toBe(before.findIndex((t) => t?.includes('Post two practice rounds')));
  });

  // W21 (12 Nov): the tile is today and the six days after it, so on a Wednesday it ran to next Tuesday under "This week".
  it('the week card says the next 7 days, never this week, and lists only the days with something on', () => {
    show(PREVIEW_HUB_COACH);
    const week = region('Next 7 days');
    expect(week.textContent).not.toMatch(/this week/i);
    const busy = PREVIEW_HUB_COACH.week.days.filter((d) => d.events.length || d.trip);
    expect(week.querySelectorAll('li.ch-hn-day')).toHaveLength(busy.length);
    expect(week.querySelector('li.ch-hn-day')?.textContent).toContain('Today');
  });

  // Prod audit 2026-11-15, N13P-40: "On the road" sat right above "Nothing on Fri 13".
  it('a trip day with no events says the trip, never Nothing on', () => {
    const days = PREVIEW_HUB_COACH.week.days.map((d) => (d.date === '2026-10-18' ? { ...d, events: [], trip: 'Pinehurst' } : d));
    show({ ...PREVIEW_HUB_COACH, week: { days, error: false } });
    const week = region('Next 7 days');
    const sat = [...week.querySelectorAll('li.ch-hn-day')].find((li) => li.textContent?.includes('Sat'))!;
    expect(sat.querySelector('.ch-hn-tripline')?.textContent).toBe('Pinehurst');
    expect(week.textContent).not.toMatch(/Nothing on/);
  });

  it('a read that failed says so in its own card, never as an empty one', () => {
    show({ ...PREVIEW_HUB_COACH, week: { days: [], error: true } });
    const week = region('Next 7 days');
    expect(week.querySelector('[role="alert"]')?.textContent).toMatch(/^The next 7 days didn’t load/);
    expect(within(week).queryByText(/Nothing on the calendar/)).toBeNull();
    // The rest of Home still stands.
    expect(region('Waiting on')).toBeTruthy();
  });
});

describe('100101 100102 Team Hub · Tasks (a player has the tab; the coach’s board)', () => {
  it('the coach’s board counts tasks in its figures, and says player assignments over its track', () => {
    show(PREVIEW_HUB_COACH, 'tasks');
    const board = region('This season’s tasks');
    expect([...board.querySelectorAll('.ch-hn-sum > span')].map((s) => said(s))).toEqual(['3open', '1overdue', '1complete']);
    expect(board.querySelector('.ch-hn-sum > span.is-warn')?.textContent).toContain('overdue');
    expect(within(board).getByText('Player assignments: 13 of 23 done')).toBeTruthy();
    expect(board.querySelector('.ch-hn-track')?.getAttribute('aria-hidden')).toBe('true');
    expect(within(board).getByText('The overdue task hasn’t been done by anyone.').className).toContain('is-warn');
  });

  it('each task shows its completion as a figure with a track, not a ring', () => {
    show(PREVIEW_HUB_COACH, 'tasks');
    expect(document.querySelector('.ch-hb-ring')).toBeNull();
    const first = document.querySelector('.ch-hn-trow .ch-hn-meter')!;
    expect(first.textContent).toBe('0 of 6');
    expect(first.querySelector('.ch-hn-meter__bar')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('overdue says so in amber text, never red', () => {
    show(PREVIEW_HUB_COACH, 'tasks');
    const overdue = screen.getByText('Overdue · Oct 10');
    expect(overdue.className).toContain('is-warn');
    expect(overdue.className).not.toMatch(/danger|error|red/);
  });

  it('a player has a Tasks tab with their own list, and ticking a task writes it', async () => {
    const { user, w } = show(PREVIEW_HUB_PLAYER, 'home');
    await user.click(screen.getByRole('tab', { name: /^Tasks/ }));
    expect(await screen.findByRole('heading', { name: 'To do' })).toBeTruthy();
    // A player gets no team board and no delete.
    expect(screen.queryByRole('region', { name: 'This season’s tasks' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^More for/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete task' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Submit eligibility form' }));
    expect(w.completeTask).toHaveBeenCalledWith('t4');
  });

  it('a notification that names a task opens a player on the Tasks tab', () => {
    show(PREVIEW_HUB_PLAYER, null, writes(), { focusTask: 't1' });
    expect(screen.getByRole('tab', { name: /^Tasks/, selected: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign travel waiver' })).toBeTruthy();
  });
});

describe('Team Hub · the trip card at phone width (A24)', () => {
  it('a date or a time never breaks inside itself, only between', () => {
    show(PREVIEW_HUB_PLAYER);
    const card = focal();
    // Visual pass 2026-10-28: the space before a separator is U+00A0 as well, so a wrapped line breaks after "·" or "–",
    // never opening on one.
    expect(card.querySelector('.ch-hn-focal__name span')?.textContent).toContain('Mon, Nov 3 – Wed 5');
    const stop = (k: string) => [...card.querySelectorAll('.ch-hn-rail > div')].find((d) => d.querySelector('dt')?.textContent === k)!;
    expect(stop('Leaves').querySelector('b')?.textContent).toBe('Mon · 12:00 PM');
    expect(stop('Home').querySelector('b')?.textContent).toBe('Wed · 5:00 PM');
    expect(stop('Stays').querySelector('em')?.textContent).toBe('Pine Needles · Southern Pines, NC');
  });
});

describe('Team Hub · Travel', () => {
  it('the chosen trip counts the days to go, and only that card counts', () => {
    show(PREVIEW_HUB_COACH, 'travel');
    const counts = [...document.querySelectorAll('.ch-hn-count')];
    expect(counts.map((c) => said(c))).toEqual(['20days to go']);
    expect(counts[0]!.closest('.ch-hn-focal')).toBe(region('Carolina Fall Invitational'));
  });

  it('says leaves tomorrow or today rather than a figure of one or none', () => {
    const [first, ...rest] = PREVIEW_HUB_COACH.trips.rows;
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [{ ...first!, inDays: 1 }, ...rest], error: false } }, 'travel');
    expect(said(document.querySelector('.ch-hn-count')!)).toBe('Tomorrow');
  });
});
