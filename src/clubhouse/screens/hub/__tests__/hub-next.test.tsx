import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup as cleanupAll, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

/**
 * Team Hub "Next up" (docs/clubhouse/team-hub, behind clubhouse_team_hub_next) on the preview fixtures: each tab's body,
 * the badges, the player's queue and ticks, and a failed read that never reads as "nothing". Off, the page is today's.
 */

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({
  chReport: vi.fn(),
  chTrail: vi.fn(),
  chTagSession: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/app/golf/actions/communication', () => ({
  acknowledgeAnnouncement: vi.fn(),
}));
vi.mock('@/app/golf/actions/announcements', () => ({
  createEnrichedAnnouncement: vi.fn(),
  deleteAnnouncement: vi.fn(),
  updateAnnouncement: vi.fn(),
}));
vi.mock('@/app/golf/actions/documents', () => ({
  createGolfDocument: vi.fn(),
  deleteGolfDocument: vi.fn(),
  getPreviewUrl: vi.fn(),
  uploadGolfDocument: vi.fn(),
}));
vi.mock('@/app/golf/actions/calendar-events', () => ({
  respondToEvent: vi.fn(),
  updateGolfEvent: vi.fn(),
}));
vi.mock('@/app/golf/actions/tasks', () => ({
  completeTask: vi.fn(),
  uncompleteTask: vi.fn(),
  createTask: vi.fn(),
  deleteTask: vi.fn(),
}));
vi.mock('@/app/golf/actions/travel', () => ({
  createGolfTravelItinerary: vi.fn(),
  getTravelerClassConflicts: vi.fn(),
  updateGolfTravelItinerary: vi.fn(),
  deleteGolfTravelItinerary: vi.fn(),
}));

import { PREVIEW_HUB_COACH, PREVIEW_HUB_PLAYER } from '../../../preview/fixtures-hub';
import type { ChTeamHub } from '../../../data/hub';
import { ToastProvider } from '../../../ui/Toast';
import { HubFigure } from '../next/HubFigure';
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

function show(data: ChTeamHub, tab: ChHubTab = 'home', w = writes()) {
  const user = userEvent.setup();
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse" data-motion="off">
          <TeamHub data={data} writes={w} initialTab={tab} viewerName="Maya Reyes" />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return { user, w };
}

const tab = (name: RegExp) => screen.getByRole('tab', { name });

describe('Team Hub "Next up"', () => {
  it('last season’s tasks are listed apart and not counted, and one with nobody left says so (HUB-C26, HUB-C27)', async () => {
    const d = PREVIEW_HUB_COACH;
    const gone = { ...d.tasks.rows[1]!, id: 't8', title: 'Pay locker fee', done: [0, 0] as [number, number] };
    const { user } = show({ ...d, tasks: { ...d.tasks, rows: [...d.tasks.rows, gone] } }, 'tasks');
    const board = within(screen.getByRole('region', { name: 'This season’s tasks' }));
    // Four with somebody to do them: three open, one of them late, one complete.
    expect(board.getByText('Player assignments: 13 of 23 done')).toBeInTheDocument();
    const older = within(screen.getByRole('region', { name: 'From last season' }));
    expect(older.getByRole('button', { name: /Return the team rain suit/ })).toHaveTextContent('Was due Jun 5');
    const row = screen.getByRole('button', { name: /Pay locker fee/ });
    expect(row).toHaveTextContent('No one left to do this');
    await user.click(row);
    expect(screen.getByText('Everyone it was given to has left the team.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete task' })).toBeInTheDocument();
  });

  it('is the Team Hub: "Next up" draws every tab, and the old strip under the title is gone', () => {
    show(PREVIEW_HUB_COACH);
    expect(document.querySelector('.ch-hb-strip')).toBeNull();
    expect(document.querySelector('.ch-hn')).not.toBeNull();
  });

  it('a coach’s Home: the next trip with its countdown, Waiting on, the next 7 days, the latest post; no strip', () => {
    show(PREVIEW_HUB_COACH);
    expect(document.querySelector('.ch-hb-strip')).toBeNull();
    expect(screen.getByText('Next trip')).toBeTruthy();
    expect(screen.getAllByRole('img', { name: /^\d+$/ }).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Waiting on' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Next 7 days' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Latest post' })).toBeTruthy();
  });

  it('a tab with a badge says its figure', () => {
    show(PREVIEW_HUB_COACH);
    expect(tab(/^Announcements \d+$/)).toBeTruthy();
    expect(tab(/^Tasks \d+$/)).toBeTruthy();
    expect(tab(/^Travel$/)).toBeTruthy();
  });

  it('a coach’s Waiting on row opens to what that player owes', async () => {
    const { user } = show(PREVIEW_HUB_COACH);
    const card = screen.getByRole('heading', { name: 'Waiting on' }).closest('section')!;
    const row = within(card).getAllByRole('button', { expanded: false })[0]!;
    await user.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(card.querySelector('.ch-hn-owed li')).not.toBeNull();
  });

  it('a player ticks a task in Tasks: it moves to Done and the badge drops', async () => {
    const { user, w } = show(PREVIEW_HUB_PLAYER, 'tasks');
    const before = Number(tab(/^Tasks \d+$/).querySelector('.ch-hb-seg__n')!.textContent);
    const todo = screen.getByRole('heading', { name: 'To do' }).closest('section')!;
    const box = within(todo).getAllByRole('button', { pressed: false })[0]!;
    await user.click(box);
    expect(w.completeTask).toHaveBeenCalled();
    const after = screen.queryByRole('tab', { name: /^Tasks \d+$/ });
    expect(after ? Number(after.querySelector('.ch-hb-seg__n')!.textContent) : 0).toBe(before - 1);
  });

  it('the coach’s Announcements: Post to the team…, the lead post and its read margin', () => {
    show(PREVIEW_HUB_COACH, 'ann');
    expect(screen.getByRole('button', { name: /Post to the team/ })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Who has acknowledged it' })).toBeTruthy();
  });

  it('Travel draws the trip, its itinerary and the travelers; Tasks the board', () => {
    show(PREVIEW_HUB_COACH, 'travel');
    expect(screen.getByRole('heading', { name: 'Itinerary' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Travelers' })).toBeTruthy();
    cleanupAll();
    show(PREVIEW_HUB_COACH, 'tasks');
    expect(screen.getByText('overdue')).toBeTruthy();
    expect(screen.getByText(/Player assignments:/)).toBeTruthy();
  });

  describe('a trip says where it stands (HUB-C14) and what a traveler needs (HUB-C15)', () => {
    const cfi = PREVIEW_HUB_PLAYER.trips.rows[0]!;
    const only = (over: Partial<typeof cfi>) => show({ ...PREVIEW_HUB_PLAYER, trips: { rows: [{ ...cfi, ...over }], error: false } }, 'travel');
    const stops = () => [...document.querySelectorAll('.ch-hn-rail dt')].map((d) => d.textContent);
    const plan = [
      { id: 'a', title: 'Round 1', date: '2026-11-03', label: 'Mon Nov 3', time: '8:10 AM', through: null, location: 'No. 8' },
      { id: 'b', title: 'Round 2', date: '2026-11-04', label: 'Tue Nov 4', time: '9:00 AM', through: null, location: null },
    ];

    it('on the road: the day it is on, "Left", and the days behind it', () => {
      only({ phase: 'away', dayOf: [2, 3], inDays: null, toGo: null, plan });
      expect(screen.getByText('On the road · Day 2 of 3')).toBeTruthy();
      expect(stops()).toEqual(['Left', 'Stays', 'Home']);
      expect(screen.getByText('Round 1')).toBeTruthy();
      expect(screen.getByText('8:10 AM · No. 8')).toBeTruthy();
      expect(screen.getByText('Round 2')).toBeTruthy();
    });

    it('over: "Past trip", with its days still there', () => {
      only({ phase: 'past', upcoming: false, inDays: null, toGo: null, plan });
      expect(screen.getByText('Past trip')).toBeTruthy();
      expect(screen.queryByText('Next trip')).toBeNull();
      expect(stops()).toEqual(['Left', 'Stayed', 'Back']);
      expect(screen.getByText('Round 1')).toBeTruthy();
    });

    it('a plan that didn’t load says so', () => {
      only({ plan: null });
      expect(screen.getByText('The day by day didn’t load.')).toBeTruthy();
    });

    it('a van trip says "Van leaves" with a van, and a flight a plane', () => {
      only({ transport: 'van' });
      expect(screen.getByText(/^Van leaves /)).toBeTruthy();
      expect(document.querySelector('.ch-hn-facts .lucide-van')).toBeTruthy();
      expect(document.querySelector('.ch-hn-facts .lucide-bus')).toBeNull();
      cleanupAll();
      only({ transport: 'flight' });
      expect(document.querySelector('.ch-hn-facts .lucide-plane')).toBeTruthy();
    });

    it('the hotel’s address opens a map and its number calls', () => {
      only({ hotelAddress: '1 Main St, Southern Pines', hotelPhone: '(555) 010-0100' });
      expect(screen.getByRole('link', { name: '1 Main St, Southern Pines' }).getAttribute('href')).toBe('https://maps.apple.com/?q=1%20Main%20St%2C%20Southern%20Pines');
      expect(screen.getByRole('link', { name: '(555) 010-0100' }).getAttribute('href')).toBe('tel:5550100100');
    });
  });

  // team-hub-12: Travel drew every team trip as the player's own, rooms and bus time included.
  it('Travel tells a player who is not on a trip so, with no itinerary under it', () => {
    const trip = { ...PREVIEW_HUB_PLAYER.trips.rows[0]!, mine: false };
    show({ ...PREVIEW_HUB_PLAYER, trips: { rows: [trip], error: false } }, 'travel');
    expect(screen.getByText('Team away. You’re not on this trip.')).toBeTruthy();
    expect(screen.queryByText('Next trip')).toBeNull();
    expect(screen.queryByText('Rooms')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Itinerary' })).toBeNull();
    expect(screen.queryByText(/haven’t added the hotel/)).toBeNull();
    expect(document.querySelector('.ch-hn-rail')).toBeNull();
    expect(screen.getByText(trip.name)).toBeTruthy();
  });

  it('a player whose reads failed is told so, never "Nothing is asked of you"', () => {
    show({
      ...PREVIEW_HUB_PLAYER,
      rsvps: { rows: [], error: true },
      announcements: { rows: [], error: true },
      tasks: { rows: [], error: true },
    });
    expect(screen.queryByText('Nothing is asked of you')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Your queue' })).toBeTruthy();
  });

  // Player audit 13 Dec 2026: Your queue leaves out the post Latest post features (queueOf's shownPost), so Home must offer
  // that one's Got it there. Every post the player owes has exactly one Got it on Home: the featured one in Latest post,
  // the rest in Your queue, and nothing says "Nothing is asked of you".
  it('a player’s Home offers a Got it for every post they owe, once each', () => {
    const base = PREVIEW_HUB_PLAYER.announcements.rows[0]!;
    const post = (id: string, over: Partial<typeof base> = {}) => ({ ...base, id, title: `Post ${id}`, needAck: true, acked: false, ...over });
    show({
      ...PREVIEW_HUB_PLAYER,
      announcements: { rows: [post('new', { needAck: false }), post('owed1'), post('owed2'), post('done', { acked: true }), post('july')], error: false },
    });
    const gotIt = screen.getAllByRole('button', { name: 'Got it' });
    const owedTitles = gotIt.map((b) => b.closest('li, .ch-hn-lp')?.textContent ?? '');
    expect(gotIt).toHaveLength(3);
    for (const id of ['owed1', 'owed2', 'july']) expect(owedTitles.filter((t) => t.includes(`Post ${id}`))).toHaveLength(1);
    const latest = screen.getByRole('heading', { name: 'Latest post' }).closest('section')!;
    expect(within(latest).getByText('Post owed1')).toBeTruthy();
    expect(within(latest).getByRole('button', { name: 'Got it' })).toBeTruthy();
    expect(screen.queryByText('Nothing is asked of you')).toBeNull();
  });

  // HUB-C21: with one post waiting and nothing else, Home said "Nothing is asked of you" under the post asking for a Got it.
  it('a post still waiting leads a player’s Home, counts as something to do, and leaves once acknowledged', async () => {
    const base = PREVIEW_HUB_PLAYER.announcements.rows[0]!;
    const { user } = show({
      ...PREVIEW_HUB_PLAYER,
      rsvps: { ...PREVIEW_HUB_PLAYER.rsvps, rows: [] },
      tasks: { ...PREVIEW_HUB_PLAYER.tasks, rows: [] },
      announcements: { rows: [{ ...base, id: 'only', title: 'Bus moved', needAck: true, acked: false }], error: false },
    });
    const post = screen.getByRole('heading', { name: 'Latest post' });
    const queue = screen.getByRole('heading', { name: 'Your queue' });
    expect(post.compareDocumentPosition(queue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(queue.closest('section')!).getByText('1 to do')).toBeTruthy();
    expect(screen.queryByText('Nothing is asked of you')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    expect(await screen.findByText('Nothing is asked of you')).toBeTruthy();
    // Got it moves nothing under the thumb: the card stays where it was.
    expect(screen.getByRole('heading', { name: 'Latest post' }).compareDocumentPosition(screen.getByRole('heading', { name: 'Your queue' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // HUB-C19: "Up next" kept showing the morning's finished practice.
  it('Up next passes over what has finished and says Now for what is on', () => {
    const day = PREVIEW_HUB_PLAYER.week.days[0]!;
    const ev = (id: string, title: string, phase?: 'now' | 'over') => ({ id, title, time: '9:00 AM', place: null, kind: 'practice', phase });
    const week = (events: ReturnType<typeof ev>[]) => ({ ...PREVIEW_HUB_PLAYER, trips: { rows: [], error: false }, week: { days: [{ ...day, trip: null, events }], error: false } });
    show(week([ev('a', 'Early range', 'over'), ev('b', 'Short game', 'now'), ev('c', 'Dinner')]));
    expect(screen.getByText('Now').closest('.ch-hn-focal')!.textContent).toContain('Short game');
    cleanupAll();
    show(week([ev('a', 'Early range', 'over'), ev('c', 'Dinner')]));
    expect(screen.getByText('Up next').closest('.ch-hn-focal')!.textContent).toContain('Dinner');
  });

  // HUB-C28 and HUB-C20: a queue row said neither what the task was nor which day the reply was for.
  it('a queue row names the reply’s day and the task’s words, and opens the task', async () => {
    const t = { ...PREVIEW_HUB_PLAYER.tasks.rows[0]!, id: 'tk', title: 'Send your transcript', category: 'Academics', description: 'Official copy only.\nEmail it to the registrar.', status: 'pending' as const };
    const r = { ...PREVIEW_HUB_PLAYER.rsvps.rows[0]!, date: '2026-10-16', meta: '7:30 PM · Carolina Inn', mine: 'pending' as const };
    const { user } = show({ ...PREVIEW_HUB_PLAYER, tasks: { ...PREVIEW_HUB_PLAYER.tasks, rows: [t] }, rsvps: { ...PREVIEW_HUB_PLAYER.rsvps, rows: [r] } });
    expect(screen.getByText('Fri, Oct 16 · 7:30 PM · Carolina Inn')).toBeTruthy();
    expect(screen.getByText('Official copy only.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Open Send your transcript' }));
    expect(tab(/^Tasks/).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Academics')).toBeTruthy();
    expect(screen.getByText(/Email it to the registrar\./)).toBeTruthy();
  });

  // HUB-C08: a post that asks for nothing said "0 of 6 read" though nothing records reading.
  it('a post that asks for no sign off says how many it went to, never who read it', () => {
    const base = PREVIEW_HUB_COACH.announcements.rows[0]!;
    const plain = (id: string) => ({ ...base, id, title: `Post ${id}`, needAck: false, ackCount: 0, recipients: 6 });
    show({ ...PREVIEW_HUB_COACH, announcements: { rows: [plain('one'), plain('two')], error: false } }, 'ann');
    expect(within(screen.getByRole('complementary', { name: 'Who it went to' })).getByText('6 players')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/0 of 6|\bread\b/i);
  });

  // HUB-C24: an earlier post was two lines with no way to read the rest.
  it('an earlier post opens in place to all of it, and Home’s latest post opens it', async () => {
    const base = PREVIEW_HUB_COACH.announcements.rows[0]!;
    const rows = [
      { ...base, id: 'new', title: 'Newest', body: 'Short.' },
      { ...base, id: 'old', title: 'Older', body: 'Line one.\nLine two.', needAck: true, notAcked: ['Ava Lindqvist'], ackCount: 5, recipients: 6 },
    ];
    const { user } = show({ ...PREVIEW_HUB_COACH, announcements: { rows, error: false } });
    await user.click(screen.getByRole('button', { name: 'Open Newest' }));
    expect(tab(/^Announcements/).getAttribute('aria-selected')).toBe('true');
    const older = screen.getByRole('button', { name: 'Older' });
    expect(older.getAttribute('aria-expanded')).toBe('false');
    await user.click(older);
    expect(older.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Still to acknowledge: Ava Lindqvist')).toBeTruthy();
  });

  // HUB-C29: a coach's private file read "Shared with players".
  it('a file only coaches can open says so; one the team can see says its type and date', () => {
    const folder = PREVIEW_HUB_COACH.documents.folders[0]!;
    const file = { ...folder.files[0]!, planId: undefined, type: 'PDF', date: 'Oct 14' };
    show({ ...PREVIEW_HUB_COACH, documents: { ...PREVIEW_HUB_COACH.documents, folders: [{ ...folder, files: [{ ...file, id: 'x', title: 'Budget', isPublic: false }, { ...file, id: 'y', title: 'Pairings', isPublic: true }] }] } }, 'docs');
    expect(screen.getByRole('button', { name: 'Open Budget, Only coaches · PDF · Oct 14' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open Pairings, PDF · Oct 14' })).toBeTruthy();
    // EAR-C6, EAR-C70: two facts at most on one line, and the row's mark says it opens rather than downloads.
    const budget = screen.getByRole('button', { name: /^Open Budget/ });
    expect(budget.querySelector('.ch-hn-1line')?.textContent).toBe('Only coaches · Oct 14');
    expect(budget.querySelector('.lucide-download')).toBeNull();
    expect(budget.querySelector('.lucide-chevron-right')).not.toBeNull();
  });

  // HUB-C40: a deleted row fades where it stood; the list used to jump.
  it('a file that goes leaves in place, then the list closes', async () => {
    const folder = PREVIEW_HUB_COACH.documents.folders[0]!;
    const file = { ...folder.files[0]!, type: 'PDF', date: 'Oct 14', isPublic: true };
    const withFiles = (ids: string[]) => ({ ...PREVIEW_HUB_COACH, documents: { ...PREVIEW_HUB_COACH.documents, folders: [{ ...folder, files: ids.map((id) => ({ ...file, id, title: `File ${id}` })) }] } });
    const page = (ids: string[]) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamHub data={withFiles(ids)} writes={writes()} initialTab="docs" viewerName="Maya Reyes" />
          </div>
        </ToastProvider>
      </LazyMotion>
    );
    const { rerender } = render(page(['a', 'b']));
    rerender(page(['b']));
    expect(screen.getByText('File a').closest('li')!.hasAttribute('data-leaving')).toBe(true);
    await waitFor(() => expect(screen.queryByText('File a')).toBeNull(), { timeout: 3000 });
    expect(screen.getByText('File b')).toBeTruthy();
  });

  // HUB-C39: the page arrived with 0 in every figure, then counted up to the real one.
  it('a figure is sent with its real value', () => {
    expect(renderToString(<HubFigure value={5} of={9} />).replace(/<!-- -->/g, '')).toMatch(/<span aria-hidden="true">5</);
  });

  // HUB-C04: a player who answered "can't go" was still counted as traveling.
  it('a trip names who can’t go apart from who is traveling', () => {
    const t = { ...PREVIEW_HUB_COACH.trips.rows[0]!, travelers: ['Theo Marchetti'], travelerIds: ['theo'], travelerCount: 1, cantGo: ['Ava Lindqvist'] };
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [t], error: false } }, 'travel');
    expect(screen.getByText('Can’t go: Ava Lindqvist')).toBeTruthy();
  });

  // Codex on #2986 (P1): the tab the page opens on draws in place; only a tab change plays the rise (src/clubhouse/AGENTS.md:
  // content is visible on the first frame, no first-paint stagger).
  it('the opening tab draws in place; a tab chosen after it rises', async () => {
    const user = userEvent.setup();
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamHub data={PREVIEW_HUB_COACH} writes={writes()} initialTab="home" viewerName="Maya Reyes" />
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    // A rise starts hidden: Motion 15 mounts `opacity: 0` as 0.001 (painted, not yet seen); Motion 14 wrote 0.
    const hidden = () => [...document.querySelectorAll<HTMLElement>('.ch-hn *')].filter((el) => el.style.opacity === '0' || el.style.opacity === '0.001');
    expect(hidden()).toHaveLength(0);
    await user.click(tab(/^Tasks \d+$/));
    await screen.findByRole('heading', { name: /Tasks|Player assignments|To do/ });
    expect(hidden().length).toBeGreaterThan(0);
    // EAR-C17: a tab already seen comes back in place, the opening one included. Read on the card's own step, since the
    // panel that is leaving may still hold a card it never finished raising.
    const step = (heading: HTMLElement) => heading.closest('section')!.parentElement!.style.opacity;
    expect(step(screen.getByRole('heading', { name: /Tasks|Player assignments|To do/ }))).not.toBe('');
    await user.click(tab(/^Home$/));
    expect(step(await screen.findByRole('heading', { name: 'Waiting on' }))).toBe('');
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Tasks|Player assignments|To do/ })).toBeNull(), { timeout: 3000 });
    await user.click(tab(/^Tasks \d+$/));
    expect(step(await screen.findByRole('heading', { name: /Tasks|Player assignments|To do/ }))).toBe('');
  });

  // Codex on #2986 (P2): a trip that departed in the last 60 days is loaded, so a link naming it opens it, even while
  // another trip is upcoming.
  it('a link to a recent past trip opens that trip, not the first upcoming one', () => {
    const rows = PREVIEW_HUB_COACH.trips.rows;
    const past = { ...rows[0]!, id: 'past-trip', name: 'Past Invitational', upcoming: false };
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse" data-motion="off">
            <TeamHub
              data={{ ...PREVIEW_HUB_COACH, trips: { rows: [...rows, past], error: false } }}
              writes={writes()}
              initialTab="travel"
              focusTrip="past-trip"
              viewerName="Maya Reyes"
            />
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    expect(document.querySelector('.ch-hn-focal b')?.textContent).toBe('Past Invitational');
    expect(screen.queryByText('That trip isn’t here')).toBeNull();
  });

  // Codex on #2986 (P2): Home's Itinerary opens the trip its card is showing.
  it('Home’s Itinerary opens the trip the card shows', async () => {
    const rows = PREVIEW_HUB_COACH.trips.rows;
    const second = { ...rows[0]!, id: 'second-trip', name: 'Second Invitational', upcoming: true };
    const { user } = show({ ...PREVIEW_HUB_COACH, trips: { rows: [rows[0]!, second], error: false } });
    await user.click(screen.getByRole('button', { name: 'Next trip' }));
    await user.click(screen.getByRole('button', { name: 'Itinerary' }));
    expect(tab(/^Travel/).getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('.ch-hn-focal b')?.textContent).toBe('Second Invitational');
  });

  // Codex on #2986 (P2): a ledger group that didn't load is unknown, never "Everyone is square".
  it('a coach whose ledger reads failed is told so, never "Everyone is square"', () => {
    show({
      ...PREVIEW_HUB_COACH,
      ledger: PREVIEW_HUB_COACH.ledger!.map((r) => ({ ...r, replies: null, posts: null, tasks: null })),
    });
    const card = screen.getByRole('heading', { name: 'Waiting on' }).closest('section')!;
    expect(within(card).queryByText(/Everyone is square/)).toBeNull();
    expect(within(card).queryByText(/Everyone else is square|all square/)).toBeNull();
    expect(within(card).getByText(/^Replies didn’t load/)).toBeTruthy();
  });
});

// HUB-C05: a deleted file used to leave its posts without a word, for the coach asking and for the players reading.
describe('Team Hub · a file that posts use', () => {
  const askToDelete = async (user: ReturnType<typeof userEvent.setup>, file: string) => {
    await user.click(screen.getByRole('button', { name: `More for ${file}` }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete file' }));
    return screen.findByRole('alertdialog', { name: `Delete “${file}”?` });
  };
  const posts = (...titles: string[]) => vi.fn(() => Promise.resolve({ success: true, data: { posts: titles.map((title, i) => ({ id: `a${i}`, title })) } }));

  it('the delete question names the post the file is attached to', async () => {
    const w = { ...writes(), documentPosts: posts('Pairings are up') };
    const { user } = show(PREVIEW_HUB_COACH, 'docs', w);
    const ask = await askToDelete(user, 'NCAA hours log');
    expect(await within(ask).findByText(/It’s attached to “Pairings are up”\. Players can no longer open it there or in Documents\. This can’t be undone\./)).toBeTruthy();
    expect(w.documentPosts).toHaveBeenCalledWith('d7');
  });

  it('names two posts and counts the rest', async () => {
    const { user } = show(PREVIEW_HUB_COACH, 'docs', { ...writes(), documentPosts: posts('One', 'Two', 'Three', 'Four') });
    const ask = await askToDelete(user, 'NCAA hours log');
    expect(await within(ask).findByText(/It’s attached to “One”, “Two” and 2 more posts\./)).toBeTruthy();
  });

  it('holds Delete until the posts are known, and says so when they can’t be read', async () => {
    let answer: (v: { success: boolean }) => void = () => {};
    const { user, w } = show(PREVIEW_HUB_COACH, 'docs', { ...writes(), documentPosts: vi.fn(() => new Promise<{ success: boolean }>((r) => (answer = r))) });
    const ask = await askToDelete(user, 'NCAA hours log');
    expect(within(ask).getByText(/Checking which posts use it/)).toBeTruthy();
    const del = within(ask).getByRole('button', { name: 'Delete file' }) as HTMLButtonElement;
    expect(del.disabled).toBe(true);
    answer({ success: false });
    expect(await within(ask).findByText(/We couldn’t check which posts use it\./)).toBeTruthy();
    expect(del.disabled).toBe(false);
    await user.click(del);
    expect(w.deleteDocument).toHaveBeenCalledWith('d7');
  });

  const withPost = (data: ChTeamHub, change: Partial<ChTeamHub['announcements']['rows'][number]>): ChTeamHub => ({
    ...data,
    announcements: { error: false, rows: data.announcements.rows.map((a, i) => (i === 0 ? { ...a, documentCount: 0, ...change } : a)) },
  });

  it('the post says an attachment was removed, for the player and the coach', () => {
    show(withPost(PREVIEW_HUB_PLAYER, { removedFiles: 1 }), 'ann');
    expect(screen.getByText('1 attachment was removed')).toBeTruthy();
    cleanupAll();
    show(withPost(PREVIEW_HUB_COACH, { removedFiles: 2 }), 'ann');
    expect(screen.getByText('2 attachments were removed')).toBeTruthy();
  });

  it('an edited post says when', () => {
    show(withPost(PREVIEW_HUB_PLAYER, { edited: 'Today 3:10 PM' }), 'ann');
    expect(screen.getByText(/· Edited Today 3:10 PM/)).toBeTruthy();
  });
});

describe('Travel, finished tasks and the latest card', () => {
  const [cfi, sea] = PREVIEW_HUB_COACH.trips.rows as [ChTeamHub['trips']['rows'][number], ChTeamHub['trips']['rows'][number]];
  const past = (id: string, name: string, departDate: string) => ({ ...sea, id, name, departDate, returnDate: departDate, upcoming: false, inDays: -9, phase: 'past' as const });
  const oldTrips = [past('sep', 'Rolling Hills Classic', '2026-09-12'), past('oct', 'Tar River Open', '2026-10-04')];
  const names = (region: HTMLElement) => oldTrips.map((t) => t.name).filter((n) => region.textContent!.includes(n)).sort((a, b) => region.textContent!.indexOf(a) - region.textContent!.indexOf(b));

  it('finished trips are listed newest first, beside the ones coming up', () => {
    show({ ...PREVIEW_HUB_COACH, trips: { error: false, rows: [cfi, sea, ...oldTrips] } }, 'travel');
    expect(names(screen.getByRole('region', { name: 'Past trips' }))).toEqual(['Tar River Open', 'Rolling Hills Classic']);
    expect(screen.getByRole('region', { name: 'Later trips' })).toHaveTextContent(sea.name);
    expect(screen.queryByText('No trips coming up.')).toBeNull();
  });

  it('with only finished trips it says nothing is coming up, and still shows them', () => {
    show({ ...PREVIEW_HUB_COACH, trips: { error: false, rows: oldTrips } }, 'travel');
    expect(screen.getByText('No trips coming up.')).toBeInTheDocument();
    expect(screen.getAllByText('Tar River Open').length).toBeGreaterThan(0);
  });

  it('the return shows on a trip with no hotel', () => {
    show({ ...PREVIEW_HUB_COACH, trips: { error: false, rows: [{ ...cfi, hotel: null, back: 'Wed · 5:15 PM' }] } }, 'travel');
    expect(document.querySelector('.ch-hn-focal')).toHaveTextContent('Wed · 5:15 PM');
  });

  it('a player’s Done card says the day, newest first, five and then the rest', async () => {
    const t = PREVIEW_HUB_PLAYER.tasks.rows.find((x) => x.status === 'completed')!;
    const rows = Array.from({ length: 7 }, (_, i) => ({ ...t, id: `d${i}`, title: `Form ${i}`, finished: { on: `Oct ${i + 1}`, at: `2026-10-0${i + 1}T12:00:00Z` } }));
    const { user } = show({ ...PREVIEW_HUB_PLAYER, tasks: { error: false, rows } }, 'tasks');
    const card = within(screen.getByRole('region', { name: 'Done' }));
    const shown = () => card.getAllByText(/^Form \d$/).map((e) => e.textContent);
    expect(shown()).toEqual(['Form 6', 'Form 5', 'Form 4', 'Form 3', 'Form 2']);
    expect(card.getByText(/Done Oct 7/)).toBeInTheDocument();
    await user.click(card.getByRole('button', { name: 'Show all 7' }));
    expect(shown()).toHaveLength(7);
    expect(card.getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('with nothing posted, the card is named for the updates it shows', () => {
    show({ ...PREVIEW_HUB_PLAYER, announcements: { error: false, rows: [] } });
    expect(screen.getByRole('region', { name: 'Latest updates' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Latest post' })).toBeNull();
  });
});
