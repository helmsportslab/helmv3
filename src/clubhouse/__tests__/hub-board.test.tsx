import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The board of score slips and its workspaces (RD-003, PR 2): the six tiles in every state, and how a workspace opens and closes. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
const track = vi.hoisted(() => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/track', () => track);
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams() }));
vi.mock('../screens/hub/writes', () => ({ LIVE_HUB_WRITES: {} }));

import { TeamHub } from '../screens/hub/TeamHub';
import type { ChHubWrites } from '../screens/hub/writes';
import type { ChTeamHub } from '../data/hub';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';
import { closeWorkspace, openWorkspace, workspace, workspaceTitleOf } from './hub-board-helpers';
import {
  PREVIEW_HUB_COACH,
  PREVIEW_HUB_COACH_EMPTY,
  PREVIEW_HUB_COACH_FAILED,
  PREVIEW_HUB_COACH_ONE,
  PREVIEW_HUB_COACH_PARTIAL,
  PREVIEW_HUB_COACH_ROUNDSFAIL,
  PREVIEW_HUB_PLAYER,
  PREVIEW_HUB_PLAYER_EMPTY,
  PREVIEW_HUB_PLAYER_ROUNDSFAIL,
} from '../preview/fixtures-hub';

const writes = () => ({}) as unknown as ChHubWrites;
function show(data: ChTeamHub, tab?: Parameters<typeof TeamHub>[0]['initialTab']) {
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamHub data={data} writes={writes()} initialTab={tab} viewerName="Maya Reyes" />
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
}
const tile = (id: string) => document.querySelector<HTMLElement>(`[data-slips-tab="${id}"]`)!;
const code = (c: string) => document.querySelector<HTMLElement>(`[data-ch-code="${c}"]`);

beforeEach(() => {
  hapticSpy.mockClear();
  track.chTrail.mockClear();
  window.history.replaceState(null, '', '/golf/dashboard/team-hub');
});
afterEach(cleanup);

describe('the board: six tiles', () => {
  it('draws the six tiles a coach has, in the board’s order', () => {
    show(PREVIEW_HUB_COACH);
    const ids = [...document.querySelectorAll<HTMLElement>('.ch-sl-board > [data-slips-tab]')].map((t) => t.dataset.slipsTab);
    expect(ids).toEqual(['rounds', 'travel', 'week', 'tasks', 'ann', 'docs']);
    expect(within(tile('rounds')).getByText('Recent rounds')).toBeTruthy();
    expect(within(tile('week')).getByText('This week')).toBeTruthy();
    expect(within(tile('tasks')).getByText('Tasks')).toBeTruthy();
    expect(within(tile('docs')).getByText('Documents')).toBeTruthy();
    // No tab well and no Home: the board is the page.
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });

  it('a player’s Tasks tile is their To do list', () => {
    show(PREVIEW_HUB_PLAYER);
    expect(within(tile('tasks')).getByText('To do')).toBeTruthy();
    expect(within(tile('rounds')).getByText('My rounds')).toBeTruthy();
  });

  it('every tile is one tab stop: a button named for it that opens its workspace', () => {
    show(PREVIEW_HUB_COACH);
    const opens = [...document.querySelectorAll<HTMLButtonElement>('.ch-sl-board .ch-sl-open')];
    expect(opens).toHaveLength(6);
    for (const b of opens) expect(b.tagName).toBe('BUTTON');
  });

  it('Recent rounds shows the newest round’s score slip, with a peek of the next two', () => {
    show(PREVIEW_HUB_COACH);
    const rounds = tile('rounds');
    expect(within(rounds).getByText('Jonah Okafor')).toBeTruthy();
    expect(rounds.querySelectorAll('.ch-sl-peek')).toHaveLength(2);
    expect(rounds.querySelector('.ch-sl-slip__foot')).not.toBeNull();
  });

  it('one round draws no peek; a team with no rounds draws the empty slip', () => {
    show(PREVIEW_HUB_COACH_ONE);
    expect(tile('rounds').querySelectorAll('.ch-sl-peek')).toHaveLength(0);
    cleanup();
    show(PREVIEW_HUB_COACH_EMPTY);
    expect(within(tile('rounds')).getByText(/No rounds/i)).toBeTruthy();
    expect(tile('rounds').querySelector('.ch-sl-slip')).toBeNull();
  });

  it('CH-10213 a rounds read that failed says so in its own tile and nothing else is touched', () => {
    show(PREVIEW_HUB_COACH_ROUNDSFAIL);
    expect(code('CH-10213')!.textContent).toContain('Rounds didn’t load');
    expect(tile('rounds').querySelector('.ch-sl-slip')).toBeNull();
    expect(within(tile('week')).getByText('This week')).toBeTruthy();
    expect(tile('week').querySelector('[data-ch-code]')).toBeNull();
    cleanup();
    show(PREVIEW_HUB_PLAYER_ROUNDSFAIL);
    expect(code('CH-10213')).not.toBeNull();
  });

  it('a read that failed is never drawn as an empty tile: it says it did not load, and the rest holds', () => {
    show(PREVIEW_HUB_COACH_PARTIAL);
    expect(code('CH-10206')!.textContent).toContain('Announcements didn’t load');
    expect(code('CH-10203')!.textContent).toContain('Tasks didn’t load');
    expect(within(tile('docs')).queryByText(/didn’t load/)).toBeNull();
    cleanup();
    show(PREVIEW_HUB_COACH_FAILED);
    for (const c of ['CH-10201', 'CH-10203', 'CH-10204', 'CH-10206', 'CH-10207']) expect(code(c)).not.toBeNull();
  });

  it('a player with nothing yet gets quiet empty tiles, not failures', () => {
    show(PREVIEW_HUB_PLAYER_EMPTY);
    expect(document.querySelector('.ch-sl-failed')).toBeNull();
    expect(document.querySelectorAll('.ch-sl-board > [data-slips-tab]')).toHaveLength(6);
  });
});

describe('a workspace opens from its tile and closes back to it', () => {
  it('pressing a tile opens its workspace at once, puts it in the address, and moves focus to its title', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    await openWorkspace(user, 'Tasks');
    const ws = workspace()!;
    expect(ws).not.toBeNull();
    expect(window.location.search).toBe('?tab=tasks');
    const title = workspaceTitleOf()!;
    expect(title.textContent).toBe('Tasks');
    expect(document.activeElement).toBe(title);
    expect(track.chTrail).toHaveBeenCalled();
    // The board waits underneath, out of reach.
    expect(document.querySelector('.ch-sl-page')!.hasAttribute('inert')).toBe(true);
    expect(document.querySelector('.ch-sl-page')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('Close goes back to the board, drops the address and returns focus to the tile that opened it', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    await openWorkspace(user, 'Documents');
    await closeWorkspace(user);
    await waitFor(() => expect(workspace()).toBeNull());
    expect(window.location.search).toBe('');
    expect(document.querySelector('.ch-sl-page')!.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(tile('docs').querySelector('.ch-sl-open'));
  });

  it('two quick ways out of a workspace go back once, never off Team Hub', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    await openWorkspace(user, 'Documents');
    const back = vi.spyOn(window.history, 'back');
    const close = screen.getByRole('button', { name: 'Close' });
    await user.click(close);
    await user.click(close);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(back).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(workspace()).toBeNull());
    back.mockRestore();
  });

  it('Escape closes it (the dialog’s cancel)', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    await openWorkspace(user, 'Announcements');
    const dialog = document.querySelector('dialog.ch-sl-ws')!;
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(workspace()).toBeNull());
  });

  it('?tab= deep-links straight to the workspace, and a workspace the role does not have is the board', () => {
    show(PREVIEW_HUB_COACH, 'ann');
    expect(workspace()).not.toBeNull();
    cleanup();
    show(PREVIEW_HUB_COACH, 'week');
    expect(workspaceTitleOf()!.textContent).toMatch(/This week/);
    cleanup();
    show(PREVIEW_HUB_COACH, 'rounds');
    expect(workspaceTitleOf()!.textContent).toMatch(/rounds/i);
  });

  it('the browser’s Back closes a workspace opened from the board', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    await openWorkspace(user, 'Tasks');
    window.history.back();
    await waitFor(() => expect(workspace()).toBeNull());
  });

  it('one workspace at a time: opening another closes the first', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_COACH);
    await openWorkspace(user, 'Tasks');
    await openWorkspace(user, 'Documents');
    expect(document.querySelectorAll('[data-slips-ws]')).toHaveLength(1);
    expect(workspace()!.getAttribute('data-slips-ws')).toBe('docs');
  });

  it('a coach can plan a trip and assign a task from those workspaces while trips and tasks exist; a player has neither', () => {
    show(PREVIEW_HUB_COACH, 'travel');
    expect(within(workspace()!).getByRole('button', { name: 'Plan a trip' })).toBeTruthy();
    cleanup();
    show(PREVIEW_HUB_COACH, 'tasks');
    expect(within(workspace()!).getByRole('button', { name: 'Assign a task' })).toBeTruthy();
    cleanup();
    show(PREVIEW_HUB_PLAYER, 'travel');
    expect(within(workspace()!).queryByRole('button', { name: 'Plan a trip' })).toBeNull();
    cleanup();
    show(PREVIEW_HUB_PLAYER, 'tasks');
    expect(within(workspace()!).queryByRole('button', { name: 'Assign a task' })).toBeNull();
  });

  it('with two reads failed, a failed workspace keeps its own Try again: the page’s notice is on the inert board', () => {
    show({ ...PREVIEW_HUB_COACH, tasks: { ...PREVIEW_HUB_COACH.tasks, error: true }, documents: { ...PREVIEW_HUB_COACH.documents, error: true } }, 'tasks');
    expect(within(workspace()!).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('a player’s Announcements tile never shows acknowledgement totals the player’s read does not carry (0 of 0)', () => {
    const rows = PREVIEW_HUB_PLAYER.announcements.rows.map((a) => ({ ...a, ackCount: 0, recipients: 0 }));
    show({ ...PREVIEW_HUB_PLAYER, announcements: { ...PREVIEW_HUB_PLAYER.announcements, rows } });
    expect(tile('ann').querySelector('.ch-sl-notice__n')).toBeNull();
    expect(tile('ann').textContent).not.toMatch(/of 0 acknowledged/);
    expect(within(tile('ann')).getByRole('button', { name: 'Got it' })).toBeTruthy();
  });

  it('an open invitation past the seven days keeps its reply in This week, under Further ahead', () => {
    const far = { eventId: 'far-away', title: 'Spring qualifier', date: '2027-01-28', weekday: 'Thu', day: 28, meta: '8:00 AM · Pinehurst', mandatory: false, mine: 'pending' as const, counts: null };
    show({ ...PREVIEW_HUB_PLAYER, rsvps: { rows: [...PREVIEW_HUB_PLAYER.rsvps.rows, far], error: false } }, 'week');
    expect(within(workspace()!).getByText('Further ahead')).toBeTruthy();
    const row = within(workspace()!).getByText('Spring qualifier').closest('li')!;
    expect(within(row).getByRole('button', { name: /Accept/ })).toBeTruthy();
  });

  it('CH-10201 the week loaded but the replies did not: the events show, and the workspace says the replies did not load', () => {
    show({ ...PREVIEW_HUB_PLAYER, rsvps: { rows: [], error: true } }, 'week');
    expect(code('CH-10201')).not.toBeNull();
    expect(workspace()!.textContent).toMatch(/your replies/i);
    expect(workspace()!.textContent).toContain('Short-game block');
    expect(within(workspace()!).queryByRole('button', { name: /Accept/ })).toBeNull();
  });

  it('This week holds the replies Home’s queue held: a player’s Accept, a coach’s count of who has not', async () => {
    const user = userEvent.setup();
    show(PREVIEW_HUB_PLAYER);
    await openWorkspace(user, 'Week');
    expect(within(workspace()!).getByRole('button', { name: 'Accept Team dinner' })).toBeTruthy();
    cleanup();
    show(PREVIEW_HUB_COACH);
    await openWorkspace(user, 'Week');
    expect(workspace()!.textContent).toMatch(/not accepted/);
  });
});
