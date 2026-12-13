import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup as cleanupAll, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
});
