import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Team Hub's summary surfaces (docs/clubhouse/team-hub: the board's tile figures, the pass tile, the week workspace, the
 * coach's task board) and the player's Tasks workspace, on the preview fixtures. The rules behind them are pinned in
 * hub-summary.test.ts and hub-tab-logic.test.ts; this is what the page does with them. The tab well, Home and its cards
 * (Waiting on, Your queue, the focal card) went with the board (RD-003); their facts moved to the tiles and workspaces.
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
import { openWorkspace, workspace, workspaceTitleOf } from '../../../__tests__/hub-board-helpers';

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
/** Team Hub reads its open workspace from the address, which the test before may have left on one. */
beforeEach(() => window.history.replaceState(null, '', '/'));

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
const tile = (id: string) => document.querySelector<HTMLElement>(`[data-slips-tab="${id}"]`)!;
/** The workspace a tile opened (the board stays drawn, inert, behind it). */
const body = () => document.querySelector<HTMLElement>('.ch-hn')!;
/** Travel's focal card: the chosen trip, named by the trip. */
const focal = () => document.querySelector<HTMLElement>('.ch-ws-pass')!;

describe('100101 Team Hub · the figures (the strip under the title is gone; SPEC 3.2)', () => {
  // W20 (12 Nov) made the strip's figures a number over its words; "Next up" moved them into Waiting on's first line; the
  // board (RD-003) spreads them over the tiles: the late tasks on Tasks, the unacknowledged on Announcements, the replies
  // still owed on the week workspace's events.
  it('a coach’s figures sit on their tiles: what the team owes, overdue in the warn tone', async () => {
    const { user } = show(PREVIEW_HUB_COACH);
    expect(document.querySelector('.ch-hb-strip')).toBeNull();
    expect(within(tile('tasks')).getByText('1 late').className).toContain('ch-sl-late');
    expect(said(tile('ann').querySelector('.ch-sl-notice__n')!)).toBe('5 of 6 acknowledged');
    await openWorkspace(user, 'Week');
    const meters = [...body().querySelectorAll('.ch-hn-meter')];
    // An older Maybe or Can't counts as not accepted (owner, 2026-12-03): 1 + 1, 1 + 1 and 2 + 1.
    expect(meters.map(said)).toEqual(['2 not accepted', '2 not accepted', '3 not accepted']);
    expect(meters.every((m) => m.className.includes('is-warn'))).toBe(true);
  });

  it('a read that failed leaves its figure out instead of saying zero, on the tiles and in the week', async () => {
    const { user } = show({ ...PREVIEW_HUB_COACH, tasks: { rows: [], error: true }, announcements: { rows: [], error: true }, rsvps: { rows: [], error: true } });
    expect(within(tile('tasks')).queryByText(/late|open/)).toBeNull();
    expect(tile('tasks').querySelector('.ch-sl-tasklist')).toBeNull();
    expect(tile('ann').querySelector('.ch-sl-notice__n')).toBeNull();
    expect(within(tile('ann')).queryByText(/acknowledged/)).toBeNull();
    await openWorkspace(user, 'Week');
    expect(body().querySelector('.ch-hn-meter')).toBeNull();
    expect(within(body()).queryByText(/All accepted|0 not accepted/)).toBeNull();
  });

  it('the tile figures count up and are said by their final value, in their own tile', () => {
    show(PREVIEW_HUB_COACH);
    // Tasks: a late word in the header, then each task's done of assigned.
    const first = tile('tasks').querySelector('.ch-sl-tasklist li')!;
    expect(first.textContent).toContain('Submit eligibility form');
    expect(said(first.querySelector('.ch-sl-tasklist__n .ch-num')!)).toBe('0/6');
    expect(within(tile('travel')).getByRole('img', { name: '20' })).toBeTruthy();
    cleanup();
    // A player's figures are theirs: tasks still open, the post's acknowledged count.
    show(PREVIEW_HUB_PLAYER);
    expect(within(tile('tasks')).getByText('3 open').className).not.toContain('ch-sl-late');
    expect(said(tile('ann').querySelector('.ch-sl-notice__n')!)).toBe('5 of 6 acknowledged');
    // The pass pages only the trips the player is on: a team trip they are not on is not one of its pages.
    expect(tile('travel').querySelector('.ch-sl-pager')).toBeNull();
  });
});

describe('100101 Team Hub · the board’s tiles', () => {
  it('the pass counts down to the next trip, pages to the one after, and the coach’s Edit trip is in Travel', async () => {
    const { user } = show(PREVIEW_HUB_COACH);
    const trip = tile('travel');
    expect(within(trip).getByRole('button', { name: 'Carolina Fall Invitational, open Travel' })).toBeTruthy();
    expect(within(trip).getByRole('img', { name: '20' })).toBeTruthy();
    expect(within(trip).getByText('days to go')).toBeTruthy();
    expect(within(trip).getByRole('button', { name: 'Previous trip' })).toBeDisabled();
    await user.click(within(trip).getByRole('button', { name: 'Next trip' }));
    expect(within(trip).getByRole('button', { name: 'Seahawk Intercollegiate, open Travel' })).toBeTruthy();
    expect(within(trip).getByRole('img', { name: '31' })).toBeTruthy();
    expect(within(trip).getByText('2 of 2')).toBeTruthy();
    expect(within(trip).getByRole('button', { name: 'Next trip' })).toBeDisabled();
    await openWorkspace(user, 'Travel');
    expect(within(focal()).getByRole('button', { name: /^More for / })).toBeTruthy();
  });

  it('says a trip leaving tomorrow in words, not as a figure of one', () => {
    const [first, ...rest] = PREVIEW_HUB_COACH.trips.rows;
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [{ ...first!, inDays: 1 }, ...rest], error: false } });
    expect(within(tile('travel')).getByText('Tomorrow')).toBeTruthy();
    expect(within(tile('travel')).queryByRole('img', { name: '1' })).toBeNull();
    cleanup();
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [{ ...first!, inDays: 0 }, ...rest], error: false } });
    expect(within(tile('travel')).getByText('Today')).toBeTruthy();
    expect(within(tile('travel')).queryByRole('img', { name: '0' })).toBeNull();
  });

  it('with no trip ahead, the pass says so and the week tile still holds the week’s next event', () => {
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [], error: false } });
    expect(within(tile('travel')).getByText('No trips planned')).toBeTruthy();
    expect(tile('travel').querySelector('.ch-sl-count')).toBeNull();
    const next = tile('week');
    expect(within(next).getByText('Short-game block')).toBeTruthy();
    expect(within(next).getByText('Today · Green 2')).toBeTruthy();
  });

  // GAP-H-04 (15 Nov 2026): the week offered the answer again for the same event the queue asks about. The queue is gone
  // (RD-003): the week workspace is where a player's Accept lives, and it says where each answer stands.
  it('an event that takes replies shows the player’s answer in the week, and Accept writes it there', async () => {
    const { user, w } = show(PREVIEW_HUB_PLAYER);
    await openWorkspace(user, 'Week');
    const dinner = () => [...body().querySelectorAll('li')].find((e) => e.textContent?.includes('Team dinner') && e.querySelector('.ch-num'))!;
    expect(dinner().textContent).not.toContain('Accepted');
    await user.click(within(dinner()).getByRole('button', { name: 'Accept Team dinner' }));
    expect(w.reply).toHaveBeenCalledWith('r2', 'accepted');
    expect(dinner().textContent).toContain('Accepted');
    expect(within(dinner()).queryByRole('button', { name: /^Accept/ })).toBeNull();
  });

  it('a player’s Tasks tile keeps a ticked task listed and counts what is left', async () => {
    const { user, w } = show(PREVIEW_HUB_PLAYER);
    const tasks = tile('tasks');
    expect(within(tasks).getByText('3 open')).toBeTruthy();
    const before = tasks.querySelectorAll('.ch-sl-tasklist li').length;
    await user.click(within(tasks).getByRole('button', { name: 'Post two practice rounds' }));
    expect(w.completeTask).toHaveBeenCalledWith('t2');
    expect(within(tasks).getByRole('button', { name: 'Post two practice rounds, done' })).toBeTruthy();
    expect(within(tasks).getByText('2 open')).toBeTruthy();
    expect(tasks.querySelectorAll('.ch-sl-tasklist li')).toHaveLength(before);
    // A tick acts in place: it never opens the workspace.
    expect(workspace()).toBeNull();
  });

  // W21 (12 Nov): the card is today and the six days after it, so on a Wednesday it ran to next Tuesday under "This week".
  // The tile is titled This week now (RD-003); the workspace's card still says what it holds, the next 7 days.
  it('the week workspace says the next 7 days from today, and the days with something on show their events', async () => {
    const { user } = show(PREVIEW_HUB_COACH);
    await openWorkspace(user, 'Week');
    expect(workspaceTitleOf()?.textContent).toBe('This week');
    const card = within(body()).getByRole('heading', { name: 'The next 7 days' }).closest('section')!;
    // RD-003 PR 3: a day with something on has its own heading; the empty days share one line.
    const days = [...card.querySelectorAll('.ch-ws-day')];
    expect(days).toHaveLength(PREVIEW_HUB_COACH.week.days.filter((d) => d.events.length || d.trip).length);
    const today = PREVIEW_HUB_COACH.week.days[0]!;
    expect(days[0]!.textContent).toMatch(new RegExp(`^Today ${today.day}`));
    for (const d of PREVIEW_HUB_COACH.week.days.filter((x) => !x.events.length && !x.trip)) expect(card.querySelector('.ch-ws-note')!.textContent).toContain(d.weekday);
    const busy = PREVIEW_HUB_COACH.week.days.filter((d) => d.events.length);
    expect(days.filter((d) => d.querySelector('ul'))).toHaveLength(busy.length);
    expect(card.textContent).toContain('Short-game block');
  });

  // Prod audit 2026-11-15, N13P-40: "On the road" sat right above "Nothing on Fri 13".
  it('a trip day with no events says the trip, never Nothing on', async () => {
    const days = PREVIEW_HUB_COACH.week.days.map((d) => (d.date === '2026-10-18' ? { ...d, events: [], trip: 'Pinehurst' } : d));
    const { user } = show({ ...PREVIEW_HUB_COACH, week: { days, error: false } });
    await openWorkspace(user, 'Week');
    const sat = [...body().querySelectorAll('.ch-ws-day')].find((li) => li.textContent?.includes('Sat 18'))!;
    expect(sat.querySelector('.ch-ws-trip')?.textContent).toBe('Pinehurst');
    expect(sat.textContent).not.toMatch(/Nothing on/);
  });

  it('a read that failed says so in its own tile, never as an empty one', async () => {
    const { user } = show({ ...PREVIEW_HUB_COACH, week: { days: [], error: true } });
    const week = tile('week');
    expect(week.querySelector('[data-ch-code="CH-10201"]')?.textContent).toMatch(/^The next 7 days didn’t load/);
    expect(within(week).queryByText(/No events/)).toBeNull();
    // The rest of the board still stands.
    expect(within(tile('tasks')).getByText('Submit eligibility form')).toBeTruthy();
    await openWorkspace(user, 'Week');
    expect(body().querySelector('[data-ch-code="CH-10201"]')?.textContent).toMatch(/^The next 7 days didn’t load/);
    expect(within(body()).queryByText(/No events/)).toBeNull();
  });
});

describe('100101 100102 Team Hub · Tasks (a player has the tab; the coach’s board)', () => {
  it('the coach’s board counts tasks in its figures, and says player assignments over its track', () => {
    show(PREVIEW_HUB_COACH, 'tasks');
    const board = region('This season’s tasks');
    // RD-003 PR 3: one line for the season, a segment a task, and how many are late.
    expect(board.querySelector('p')?.textContent).toBe('13 of 23 done this season');
    expect(board.querySelector('.ch-ws-late')?.textContent).toBe('1 late');
    const bar = board.querySelector('.ch-ws-sum__bar')!;
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.children).toHaveLength(PREVIEW_HUB_COACH.tasks.rows.length);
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

  it('a player has a Tasks workspace with their own list, and ticking a task writes it', async () => {
    const { user, w } = show(PREVIEW_HUB_PLAYER, 'home');
    await openWorkspace(user, 'Tasks');
    expect(await within(body()).findByRole('heading', { name: 'To do', level: 2 })).toBeTruthy();
    // A player gets no team board and no delete.
    expect(screen.queryByRole('region', { name: 'This season’s tasks' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^More for/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete task' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Submit eligibility form' }));
    expect(w.completeTask).toHaveBeenCalledWith('t4');
  });

  it('a notification that names a task opens a player on the Tasks workspace', () => {
    show(PREVIEW_HUB_PLAYER, null, writes(), { focusTask: 't1' });
    expect(workspace()).not.toBeNull();
    expect(workspaceTitleOf()?.textContent).toBe('To do');
    expect(screen.getByRole('button', { name: 'Sign travel waiver' })).toBeTruthy();
  });
});

describe('Team Hub · the trip card at phone width (A24)', () => {
  it('a date or a time never breaks inside itself, only between, on the Travel workspace’s card', () => {
    show(PREVIEW_HUB_PLAYER, 'travel');
    const card = focal();
    // Visual pass 2026-10-28: the space before a separator is U+00A0 as well, so a wrapped line breaks after "·" or "–",
    // never opening on one.
    const rail = (k: string) => [...card.querySelectorAll('.ch-sl-pass__rail > div')].find((d) => d.querySelector('dt')?.textContent === k)!;
    expect(rail('Plays').querySelector('em')?.textContent).toBe('Mon,\u00a0Nov\u00a03\u00a0– Wed\u00a05');
    expect(rail('Leaves').querySelector('em')?.textContent).toBe('Mon\u00a0· 12:00\u00a0PM');
    const fact = (k: string) => [...document.querySelectorAll('.ch-ws-facts dt')].find((d) => d.textContent === k)!.nextElementSibling!.textContent;
    expect(fact('Home')).toBe('Wed\u00a0· 5:00\u00a0PM');
    expect(fact('Bus leaves')).toContain('Mon\u00a0· 12:00\u00a0PM');
  });

  // The pass tile draws the same two facts: when it leaves and the dates it plays (RD-003; Home's stop is on Travel's card).
  it('a date or a time never breaks inside itself, only between, on the pass tile', () => {
    show(PREVIEW_HUB_PLAYER);
    const stop = (k: string) => [...tile('travel').querySelectorAll('.ch-sl-pass__rail > div')].find((d) => d.querySelector('dt')?.textContent === k)!;
    expect(stop('Leaves').querySelector('em')?.textContent).toBe('Mon · 12:00 PM');
    expect(stop('Plays').querySelector('em')?.textContent).toBe('Mon, Nov 3 – Wed 5');
    expect(stop('Plays').querySelector('b')?.textContent).toBe('Pine Needles · Southern Pines, NC');
  });
});

describe('Team Hub · Travel', () => {
  it('the chosen trip counts the days to go, and only that card counts', () => {
    show(PREVIEW_HUB_COACH, 'travel');
    const counts = [...document.querySelectorAll('.ch-ws-pass .ch-sl-count')];
    expect(counts.map((c) => said(c))).toEqual(['20days to go']);
    expect(counts[0]!.closest('.ch-ws-pass')).toBe(region('Carolina Fall Invitational'));
  });

  it('says leaves tomorrow or today rather than a figure of one or none', () => {
    const [first, ...rest] = PREVIEW_HUB_COACH.trips.rows;
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [{ ...first!, inDays: 1 }, ...rest], error: false } }, 'travel');
    expect(said(document.querySelector('.ch-ws-pass .ch-sl-count')!)).toBe('Tomorrow');
  });
});
