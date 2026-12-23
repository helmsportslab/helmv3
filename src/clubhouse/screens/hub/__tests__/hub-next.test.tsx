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
    expect(screen.getByRole('complementary', { name: 'Who has read it' })).toBeTruthy();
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

  // HUB-C39: the page arrived with 0 in every figure, then counted up to the real one.
  it('a figure is sent with its real value', () => {
    expect(renderToString(<HubFigure value={5} of={9} />).replace(/<!-- -->/g, '')).toMatch(/<span aria-hidden="true">5</);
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

describe('Team Hub · the latest card', () => {
  it('with nothing posted, the card is named for the updates it shows', () => {
    show({ ...PREVIEW_HUB_PLAYER, announcements: { error: false, rows: [] } });
    expect(screen.getByRole('region', { name: 'Latest updates' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Latest post' })).toBeNull();
  });
});
