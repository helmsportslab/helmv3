import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup as cleanupAll, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Team Hub on the preview fixtures (docs/clubhouse/team-hub): the board's tiles (RD-003), each workspace's body, the
 * tiles' figures, a player's ticks and Got its, and a failed read that never reads as "nothing". A tile opens its
 * workspace; the tab well and Home (Waiting on, Your queue, the next 7 days, the latest post) are gone.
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
import { TeamHub, type ChHubTab } from '../TeamHub';
import type { ChHubWrites } from '../writes';
import '../../../__tests__/dialog-polyfill';
import { openWorkspace, workspace } from '../../../__tests__/hub-board-helpers';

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

/** Team Hub reads its open workspace from the address, which the test before may have left on one. */
beforeEach(() => window.history.replaceState(null, '', '/'));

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

/** The open workspace's body (the board stays drawn, inert, behind it). */
const body = () => document.querySelector<HTMLElement>('.ch-hn')!;
const tile = (id: string) => document.querySelector<HTMLElement>(`[data-slips-tab="${id}"]`)!;
/** What a reader hears: a counting figure (HubFigure) says its final value by name while its digits count up. */
const said = (el: Element) => {
  const c = el.cloneNode(true) as Element;
  c.querySelectorAll('[role="img"]').forEach((i) => i.replaceWith(i.getAttribute('aria-label') ?? ''));
  return c.textContent;
};

describe('Team Hub board', () => {
  it('last season’s tasks are listed apart and not counted, and one with nobody left says so (HUB-C26, HUB-C27)', async () => {
    const d = PREVIEW_HUB_COACH;
    const gone = { ...d.tasks.rows[1]!, id: 't8', title: 'Pay locker fee', done: [0, 0] as [number, number] };
    const { user } = show({ ...d, tasks: { ...d.tasks, rows: [...d.tasks.rows, gone] } }, 'tasks');
    const board = within(screen.getByRole('region', { name: 'This season’s tasks' }));
    // Four with somebody to do them: three open, one of them late, one complete.
    expect(board.getByText('13').parentElement).toHaveTextContent('13 of 23 done this season');
    const older = within(screen.getByRole('region', { name: 'From last season' }));
    expect(older.getByRole('button', { name: /Return the team rain suit/ })).toHaveTextContent('Was due Jun 5');
    const row = screen.getByRole('button', { name: /Pay locker fee/ });
    expect(row).toHaveTextContent('No one left to do this');
    await user.click(row);
    expect(screen.getByText('Everyone it was given to has left the team.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete task' })).toBeInTheDocument();
  });

  it('is the Team Hub: the board draws six tiles, no tab well, and the old strip under the title is gone', () => {
    show(PREVIEW_HUB_COACH);
    expect(document.querySelector('.ch-hb-strip')).toBeNull();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect([...document.querySelectorAll<HTMLElement>('.ch-sl-board > [data-slips-tab]')].map((t) => t.dataset.slipsTab)).toEqual([
      'rounds',
      'travel',
      'week',
      'tasks',
      'ann',
      'docs',
    ]);
    expect(workspace()).toBeNull();
  });

  it('a coach’s board: the next trip with its countdown, the week’s next event, the tasks, the latest post; no strip', () => {
    show(PREVIEW_HUB_COACH);
    expect(document.querySelector('.ch-hb-strip')).toBeNull();
    const pass = tile('travel');
    expect(within(pass).getByRole('button', { name: 'Carolina Fall Invitational, open Travel' })).toBeTruthy();
    expect(within(pass).getByRole('img', { name: '20' })).toBeTruthy();
    expect(within(pass).getByText('days to go')).toBeTruthy();
    expect(within(tile('week')).getByText('Short-game block')).toBeTruthy();
    expect(within(tile('tasks')).getByText('Submit eligibility form')).toBeTruthy();
    expect(within(tile('ann')).getByText('Pairings and tee times for Thursday')).toBeTruthy();
  });

  // The tab well drew a figure on a tab; the tile says it in its own header (Tasks), and the post's acknowledged count.
  it('a tile with a figure says it: a coach’s late tasks, a player’s open tasks, the post’s acknowledged count', () => {
    show(PREVIEW_HUB_COACH);
    expect(within(tile('tasks')).getByText('1 late').className).toContain('ch-sl-late');
    expect(said(tile('ann').querySelector('.ch-sl-notice__n')!)).toBe('5 of 6 acknowledged');
    expect(tile('travel').querySelector('.ch-sl-aside')?.textContent).toMatch(/^1 of 2$/);
    cleanupAll();
    show(PREVIEW_HUB_PLAYER);
    expect(within(tile('tasks')).getByText('3 open')).toBeTruthy();
    expect(within(tile('tasks')).queryByText(/late/)).toBeNull();
  });

  it('a player ticks a task in Tasks: it moves to Done and the tile’s open count drops', async () => {
    const { user, w } = show(PREVIEW_HUB_PLAYER, 'tasks');
    expect(within(tile('tasks')).getByText('3 open')).toBeTruthy();
    const todo = () => within(body()).getByRole('heading', { name: 'To do' }).closest('section')!;
    const box = within(todo()).getAllByRole('button', { pressed: false })[0]!;
    await user.click(box);
    expect(w.completeTask).toHaveBeenCalled();
    expect(within(tile('tasks')).getByText('2 open')).toBeTruthy();
    expect(within(todo()).getAllByRole('button', { pressed: false })).toHaveLength(2);
    expect(within(body()).getByRole('heading', { name: 'Done' })).toBeTruthy();
  });

  it('the coach’s Announcements: New announcement in the head, the pinned notice and who has read it', () => {
    show(PREVIEW_HUB_COACH, 'ann');
    expect(screen.getByRole('button', { name: 'New announcement' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Who has acknowledged it' })).toBeTruthy();
  });

  it('Travel draws the trip, its itinerary and the travelers; Tasks the board', () => {
    show(PREVIEW_HUB_COACH, 'travel');
    expect(screen.getByRole('heading', { name: 'Itinerary' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Travelers' })).toBeTruthy();
    cleanupAll();
    show(PREVIEW_HUB_COACH, 'tasks');
    expect(screen.getAllByText(/^\d+ late$/).length).toBeGreaterThan(0);
    expect(screen.getByText(/done this season/)).toBeTruthy();
  });

  describe('a trip says where it stands (HUB-C14) and what a traveler needs (HUB-C15)', () => {
    const cfi = PREVIEW_HUB_PLAYER.trips.rows[0]!;
    const only = (over: Partial<typeof cfi>) => show({ ...PREVIEW_HUB_PLAYER, trips: { rows: [{ ...cfi, ...over }], error: false } }, 'travel');
    const stops = () => [...document.querySelectorAll('.ch-ws-facts dt')].slice(0, 3).map((d) => d.textContent);
    const plan = [
      { id: 'a', title: 'Round 1', date: '2026-11-03', label: 'Mon Nov 3', time: '8:10 AM', through: null, location: 'No. 8' },
      { id: 'b', title: 'Round 2', date: '2026-11-04', label: 'Tue Nov 4', time: '9:00 AM', through: null, location: null },
    ];

    it('on the road: the day it is on, "Left", and the days behind it', () => {
      only({ phase: 'away', dayOf: [2, 3], inDays: null, toGo: null, plan });
      expect(screen.getByText('On the road · Day 2 of 3')).toBeTruthy();
      expect(stops()).toEqual(['Bus left', 'Stays', 'Home']);
      expect(screen.getByText('Round 1')).toBeTruthy();
      expect(screen.getByText('8:10 AM · No. 8')).toBeTruthy();
      expect(screen.getByText('Round 2')).toBeTruthy();
    });

    it('over: "Past trip", with its days still there', () => {
      only({ phase: 'past', upcoming: false, inDays: null, toGo: null, plan });
      expect(screen.getByText('Past trip')).toBeTruthy();
      expect(screen.queryByText('Next trip')).toBeNull();
      expect(stops()).toEqual(['Bus left', 'Stayed', 'Back']);
      expect(screen.getByText('Round 1')).toBeTruthy();
    });

    it('a plan that didn’t load says so', () => {
      only({ plan: null });
      expect(screen.getByText('The day by day didn’t load.')).toBeTruthy();
    });

    it('a van trip says "Van leaves" with a van, and a flight a plane', () => {
      only({ transport: 'van' });
      expect([...document.querySelectorAll('.ch-ws-facts dt')].map((d) => d.textContent)).toContain('Van leaves');
      expect(document.querySelector('.ch-ws-facts .lucide-van')).toBeTruthy();
      expect(document.querySelector('.ch-ws-facts .lucide-bus')).toBeNull();
      cleanupAll();
      only({ transport: 'flight' });
      expect(document.querySelector('.ch-ws-facts .lucide-plane')).toBeTruthy();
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
    // Three reads failed, so the page says so once (events too) and each tile keeps its title and says it did not load.
    expect(screen.getByText('Some of this page didn’t load')).toBeTruthy();
    expect(within(tile('ann')).getByText(/^Announcements didn’t load/)).toBeTruthy();
    expect(tile('ann').querySelector('[data-ch-code="CH-10206"]')).not.toBeNull();
    expect(within(tile('tasks')).getByText(/^Your tasks didn’t load/)).toBeTruthy();
    expect(tile('tasks').querySelector('[data-ch-code="CH-10203"]')).not.toBeNull();
    for (const empty of ['Nothing posted yet', 'Nothing to do']) expect(screen.queryByText(empty)).toBeNull();
  });

  // Player audit 13 Dec 2026, on the board: the Announcements tile offers the Got it of the one post it features (the first
  // the player owes), and the Announcements workspace offers one Got it for every post they owe, once each.
  it('a player’s board offers a Got it for the featured post, and Announcements for every post they owe, once each', async () => {
    const base = PREVIEW_HUB_PLAYER.announcements.rows[0]!;
    const post = (id: string, over: Partial<typeof base> = {}) => ({ ...base, id, title: `Post ${id}`, needAck: true, acked: false, ...over });
    const { user } = show({
      ...PREVIEW_HUB_PLAYER,
      announcements: { rows: [post('new', { needAck: false }), post('owed1'), post('owed2'), post('done', { acked: true }), post('july')], error: false },
    });
    const featured = tile('ann');
    expect(within(featured).getByText('Post owed1')).toBeTruthy();
    expect(within(featured).getAllByRole('button', { name: 'Got it' })).toHaveLength(1);
    await openWorkspace(user, 'Announcements');
    const gotIt = within(body()).getAllByRole('button', { name: 'Got it' });
    const owedTitles = gotIt.map((b) => b.closest('article, .ch-hn-op')?.textContent ?? '');
    expect(gotIt).toHaveLength(3);
    for (const id of ['owed1', 'owed2', 'july']) expect(owedTitles.filter((t) => t.includes(`Post ${id}`))).toHaveLength(1);
    expect(screen.queryByText('Nothing is asked of you')).toBeNull();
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
  describe('an earlier post', () => {
    const base = PREVIEW_HUB_COACH.announcements.rows[0]!;
    const rows = [
      { ...base, id: 'new', title: 'Newest', body: 'Short.' },
      { ...base, id: 'old', title: 'Older', body: 'Line one.\nLine two.', needAck: true, notAcked: ['Ava Lindqvist'], ackCount: 5, recipients: 6 },
    ];
    const data = { ...PREVIEW_HUB_COACH, announcements: { rows, error: false } };
    const older = () => within(workspace()!).getByRole('button', { name: 'Older' });

    it('opens in place to all of it', async () => {
      const { user } = show(data);
      await openWorkspace(user, 'Announcements');
      expect(older().getAttribute('aria-expanded')).toBe('false');
      await user.click(older());
      expect(older().getAttribute('aria-expanded')).toBe('true');
      expect(screen.getByText('Still to acknowledge: Ava Lindqvist')).toBeTruthy();
    });

    // messages-28: a new announcement's alert opened the page at its top. Its address is ?tab=ann&post=<id>.
    it('is open when its alert is what opened the page, and a later alert on the same page opens its own', () => {
      const page = (tab: ChHubTab | undefined, post: string | null) => (
        <LazyMotion features={domAnimation}>
          <ToastProvider>
            <div className="ch-root" data-ui="clubhouse" data-motion="off">
              <TeamHub data={data} writes={writes()} initialTab={tab} viewerName="Maya Reyes" focusPost={post} />
            </div>
          </ToastProvider>
        </LazyMotion>
      );
      const first = render(page('ann', 'old'));
      expect(older().getAttribute('aria-expanded')).toBe('true');
      first.unmount();
      const { rerender } = render(page('home', null));
      expect(workspace()).toBeNull();
      rerender(page('ann', 'old'));
      expect(older().getAttribute('aria-expanded')).toBe('true');
    });

    it('is open when it is the post the tile shows: one still waiting on this player, under a newer one', async () => {
      const mine = { ...PREVIEW_HUB_PLAYER, announcements: { rows: [{ ...rows[0]!, needAck: false }, { ...rows[1]!, acked: false }], error: false } };
      const { user } = show(mine);
      await openWorkspace(user, 'Announcements');
      expect(older().getAttribute('aria-expanded')).toBe('true');
    });
  });

  // HUB-C29: a coach's private file read "Shared with players".
  it('a file only coaches can open says so; one the team can see says its type and date', () => {
    const folder = PREVIEW_HUB_COACH.documents.folders[0]!;
    const file = { ...folder.files[0]!, planId: undefined, type: 'PDF', date: 'Oct 14' };
    show({ ...PREVIEW_HUB_COACH, documents: { ...PREVIEW_HUB_COACH.documents, folders: [{ ...folder, files: [{ ...file, id: 'x', title: 'Budget', isPublic: false }, { ...file, id: 'y', title: 'Pairings', isPublic: true }] }] } }, 'docs');
    expect(screen.getByRole('button', { name: 'Open Budget, Only coaches · PDF · Oct 14' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open Pairings, PDF · Oct 14' })).toBeTruthy();
  });

  // HUB-C04: a player who answered "can't go" was still counted as traveling.
  it('a trip names who can’t go apart from who is traveling', () => {
    const t = { ...PREVIEW_HUB_COACH.trips.rows[0]!, travelers: ['Theo Marchetti'], travelerIds: ['theo'], travelerCount: 1, cantGo: ['Ava Lindqvist'] };
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [t], error: false } }, 'travel');
    expect(screen.getByText('Can’t go: Ava Lindqvist')).toBeTruthy();
  });

  // The featured post's Got it acts in place on the tile: it reads "Acknowledged" and its count takes the player's tick.
  it('a player’s Got it on the Announcements tile acknowledges in place', async () => {
    const { user, w } = show(PREVIEW_HUB_PLAYER);
    const ann = tile('ann');
    const before = Number(/^(\d+) of/.exec(said(ann.querySelector('.ch-sl-notice__n')!)!)![1]);
    await user.click(within(ann).getByRole('button', { name: 'Got it' }));
    expect(w.acknowledge).toHaveBeenCalled();
    expect(within(ann).getByRole('button', { name: 'Acknowledged' })).toBeDisabled();
    expect(said(ann.querySelector('.ch-sl-notice__n')!)).toMatch(new RegExp(`^${before + 1} of`));
    expect(workspace()).toBeNull();
  });

  // Codex on #2986 (P1): the page opens drawn in place; content is visible on the first frame, no first-paint stagger
  // (src/clubhouse/AGENTS.md). A workspace a tile opens rises by its own motion (board/__tests__/motion.test.tsx, "the title
  // and rows rise 10 px from +120 ms"), which jsdom has no animations for, so only the opening views are drawn here.
  it('the board and a deep-linked workspace draw in place: nothing starts hidden', () => {
    // A rise starts hidden: Motion 15 mounts `opacity: 0` as 0.001 (painted, not yet seen); Motion 14 wrote 0.
    const hidden = () => [...document.querySelectorAll<HTMLElement>('.ch-sl-board *, .ch-hn *')].filter((el) => el.style.opacity === '0' || el.style.opacity === '0.001');
    const motionOn = (data: ChTeamHub, initialTab: ChHubTab) =>
      render(
        <LazyMotion features={domAnimation}>
          <ToastProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamHub data={data} writes={writes()} initialTab={initialTab} viewerName="Maya Reyes" />
            </div>
          </ToastProvider>
        </LazyMotion>,
      );
    motionOn(PREVIEW_HUB_COACH, 'home');
    expect(document.querySelector('.ch-sl-board')).not.toBeNull();
    expect(hidden()).toHaveLength(0);
    cleanupAll();
    motionOn(PREVIEW_HUB_COACH, 'tasks');
    expect(body()).not.toBeNull();
    expect(hidden()).toHaveLength(0);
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
    expect(document.querySelector('.ch-ws-pass h3')?.textContent).toBe('Past Invitational');
    expect(screen.queryByText('That trip isn’t here')).toBeNull();
  });

  // Codex on #2986 (P2): the trip the card is showing is the trip Travel opens. On the board the pass tile is the card: page
  // it to the second trip and press it.
  it('the pass tile opens Travel on the trip the card shows', async () => {
    const rows = PREVIEW_HUB_COACH.trips.rows;
    const second = { ...rows[0]!, id: 'second-trip', name: 'Second Invitational', upcoming: true };
    const { user } = show({ ...PREVIEW_HUB_COACH, trips: { rows: [rows[0]!, second], error: false } });
    await user.click(within(tile('travel')).getByRole('button', { name: 'Next trip' }));
    await user.click(within(tile('travel')).getByRole('button', { name: 'Second Invitational, open Travel' }));
    expect(workspace()).not.toBeNull();
    expect(document.querySelector('.ch-ws-pass h3')?.textContent).toBe('Second Invitational');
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
