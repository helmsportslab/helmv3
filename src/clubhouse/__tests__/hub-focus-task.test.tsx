import { LazyMotion, domAnimation } from 'motion/react';
import { workspace, workspaceTitleOf } from './hub-board-helpers';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A task notification (`?task=<id>`) opens Team Hub on that task: its row scrolls into view once, and a coach's opens. */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/app/golf/actions/announcements', () => ({ getAnnouncementsWithMeta: vi.fn(), createEnrichedAnnouncement: vi.fn(), deleteAnnouncement: vi.fn(), updateAnnouncement: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: vi.fn(), createGolfDocument: vi.fn(), deleteGolfDocument: vi.fn(), getPreviewUrl: vi.fn(), uploadGolfDocument: vi.fn() }));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn() }));
vi.mock('@/app/golf/actions/tasks', () => ({ completeTask: vi.fn(), uncompleteTask: vi.fn(), createTask: vi.fn(), deleteTask: vi.fn() }));
vi.mock('@/app/golf/actions/travel', () => ({ createGolfTravelItinerary: vi.fn(), getTravelerClassConflicts: vi.fn() }));

import { TeamHub, type ChHubTab } from '../screens/hub/TeamHub';
import type { ChTeamHub } from '../data/hub';
import type { ChHubWrites } from '../screens/hub/writes';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';
import { PREVIEW_HUB_COACH, PREVIEW_HUB_PLAYER } from '../preview/fixtures-hub';

const ok = () => Promise.resolve({ success: true });
const writes = new Proxy({} as ChHubWrites, { get: () => vi.fn(ok) });

const scrolled: Array<{ el: Element; opts: unknown }> = [];
const original = Element.prototype.scrollIntoView;
beforeEach(() => {
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element, opts?: unknown) {
    scrolled.push({ el: this, opts });
  } as typeof Element.prototype.scrollIntoView;
});
afterEach(() => {
  Element.prototype.scrollIntoView = original;
});

function hub(data: ChTeamHub, tab: ChHubTab | undefined, focusTask: string | null, focusTrip: string | null = null) {
  return (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <TeamHub data={data} writes={writes} initialTab={tab} viewerName="Maya Reyes" focusTask={focusTask} focusTrip={focusTrip} />
        </div>
      </ToastProvider>
    </LazyMotion>
  );
}
/** A coach's task row ("Next up" Tasks, SPEC 7). */
const rowOf = (title: string) => screen.getAllByText(title).map((e) => e.closest('.ch-hn-trow')).find(Boolean) as HTMLElement;
/** A player's task row, the one the Tasks workspace draws (the tile on the board under it draws its own). */
const playerRowOf = (title: string) =>
  within(workspace()!).getAllByText(title).map((e) => e.closest('.ch-hn-qi')).find(Boolean) as HTMLElement;
const opened = (row: HTMLElement) => row.querySelector(':scope > button')!.getAttribute('aria-expanded');

describe('100103 Team Hub · a notification’s task', () => {
  it('Back from another page opens the workspace the address still names, over the board the page first drew', () => {
    window.history.replaceState(null, '', '/golf/dashboard/team-hub?tab=travel');
    render(hub(PREVIEW_HUB_COACH, undefined, null));
    expect(workspace()).not.toBeNull();
    window.history.replaceState(null, '', '/');
  });

  // "Next up" opens the named row instead of washing it (SPEC 7: a row expands to who hasn't done it).
  it('a coach on the Tasks tab: the row is scrolled to and opened, and no other row is', async () => {
    render(hub(PREVIEW_HUB_COACH, 'tasks', 't2'));
    await waitFor(() => expect(scrolled).toHaveLength(1));
    const row = rowOf('Post two practice rounds');
    expect(scrolled[0]!.el).toBe(row);
    expect(opened(row)).toBe('true');
    expect(opened(rowOf('Sign travel waiver'))).toBe('false');
  });

  it('a player’s ?task= with no tab opens Tasks, and the row is scrolled to', async () => {
    render(hub(PREVIEW_HUB_PLAYER, undefined, 't1'));
    expect(workspaceTitleOf()).not.toBeNull();
    await waitFor(() => expect(scrolled).toHaveLength(1));
    expect(scrolled[0]!.el).toBe(playerRowOf('Sign travel waiver'));
  });

  it('only once: using the list or a rerender never scrolls back to the task', async () => {
    const user = userEvent.setup();
    const view = render(hub(PREVIEW_HUB_COACH, 'tasks', 't2'));
    await waitFor(() => expect(scrolled).toHaveLength(1));
    await user.click(within(rowOf('Post two practice rounds')).getAllByRole('button')[0]!);
    await user.click(within(rowOf('Sign travel waiver')).getAllByRole('button')[0]!);
    expect(opened(rowOf('Sign travel waiver'))).toBe('true');
    view.rerender(hub(PREVIEW_HUB_COACH, 'tasks', 't2'));
    expect(scrolled).toHaveLength(1);
  });

  it('a task that is not in the shown rows is left alone', async () => {
    render(hub(PREVIEW_HUB_COACH, 'tasks', 'not-here'));
    await screen.findAllByText('Post two practice rounds');
    expect(scrolled).toHaveLength(0);
    expect(document.querySelector('.ch-hn-trow.is-open')).toBeNull();
  });
});

describe('Team Hub · the trip Calendar’s View itinerary names (?tab=travel&trip=)', () => {
  // "Next up" opens Travel on the named trip (SPEC 5): it is the forest card at the top, a later trip as the next one.
  it('Travel opens on that trip, for a later trip as for the next one, and a rerender keeps it', () => {
    const view = render(hub(PREVIEW_HUB_COACH, 'travel', null, 'sea'));
    const focal = () => document.querySelector('.ch-ws-pass')!;
    expect(screen.getByRole('region', { name: 'Seahawk Intercollegiate' })).toBe(focal());
    expect(screen.getByRole('heading', { name: 'Later trips' }).closest('section')!.textContent).toContain('Carolina Fall Invitational');
    view.rerender(hub(PREVIEW_HUB_COACH, 'travel', null, 'sea'));
    expect(screen.getByRole('region', { name: 'Seahawk Intercollegiate' })).toBe(focal());
    expect(scrolled).toHaveLength(0);
  });

  it('a trip that is not in the shown rows is left alone', async () => {
    render(hub(PREVIEW_HUB_PLAYER, 'travel', null, 'not-here'));
    await screen.findAllByText('Carolina Fall Invitational');
    expect(scrolled).toHaveLength(0);
  });
});

describe('messages-28 Team Hub · an announcement notification’s post', () => {
  it('opens Announcements on the post the notification named, in full', () => {
    const older = PREVIEW_HUB_PLAYER.announcements.rows[1]!;
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamHub data={PREVIEW_HUB_PLAYER} writes={writes} initialTab="ann" viewerName="Maya Reyes" focusPost={older.id} />
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
    const open = screen.getAllByRole('button', { name: older.title }).find((b) => b.classList.contains('ch-hn-op__open'))!;
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(scrolled.some((s) => s.el.contains(open))).toBe(true);
  });

  it('another post’s link while Announcements is already open opens that one too', async () => {
    const [, first, second] = PREVIEW_HUB_PLAYER.announcements.rows;
    const page = (focusPost: string) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamHub data={PREVIEW_HUB_PLAYER} writes={writes} initialTab="ann" viewerName="Maya Reyes" focusPost={focusPost} />
          </div>
        </ToastProvider>
      </LazyMotion>
    );
    const key = (title: string) => screen.getAllByRole('button', { name: title }).find((b) => b.classList.contains('ch-hn-op__open'))!;
    const { rerender } = render(page(first!.id));
    expect(key(second!.title).getAttribute('aria-expanded')).toBe('false');
    scrolled.length = 0;
    rerender(page(second!.id));
    await waitFor(() => expect(key(second!.title).getAttribute('aria-expanded')).toBe('true'));
    expect(scrolled.some((s) => s.el.contains(key(second!.title)))).toBe(true);
    // Folding it stays the reader's choice while the address is the same.
    await userEvent.setup().click(key(second!.title));
    rerender(page(second!.id));
    expect(key(second!.title).getAttribute('aria-expanded')).toBe('false');
  });
});
