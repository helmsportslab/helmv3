import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Opening a round from Team rounds notes it for the review's Back, but only for a same-tab open. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));
vi.mock('../lib/track-server', () => ({ chLogServer: vi.fn() }));

import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import type { ContextType } from 'react';
import { PREVIEW_TEAM_ROUNDS, previewTeamRounds } from '../preview/fixtures-team-rounds';
import { resetPrefetchTabsForTests } from '../shell/use-prefetch-tabs';
import { noteOpenedFromLibrary, openedFromLibrary } from '../screens/rounds/return-state';
import { markAppRunning, RouteScope } from '../lib/session-state';
import { TeamRounds } from '../screens/rounds/TeamRounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';

function ui(data = PREVIEW_TEAM_ROUNDS, view: 'all' | 'events' = 'all') {
  return (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamRounds data={data} teamId="t1" initial={{ view }} />
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>
  );
}

// The desktop book is a table: a round opens from the link in its name cell, which covers the row.
const firstRow = () => {
  const link = document.querySelector<HTMLAnchorElement>('[role="table"] [role="row"] a.ch-trd-open[href*="/rounds/"]');
  if (!link) throw new Error('no round row');
  return link;
};
const roundId = (a: HTMLAnchorElement) => a.getAttribute('href')!.split('/rounds/')[1]!.split(/[?#]/)[0]!;

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

describe('Team rounds · opening a round', () => {
  it('notes a plain click so the review’s Back steps back to the list', () => {
    render(ui());
    const a = firstRow();
    fireEvent.click(a, { button: 0 });
    expect(openedFromLibrary(roundId(a))).toBe(true);
  });

  it('leaves no note for a Ctrl or Cmd click (a new tab)', () => {
    render(ui());
    const a = firstRow();
    fireEvent.click(a, { button: 0, ctrlKey: true });
    fireEvent.click(a, { button: 0, metaKey: true });
    expect(openedFromLibrary(roundId(a))).toBe(false);
    expect(screen.getAllByRole('link').length).toBeGreaterThan(0);
  });
});

describe('Team rounds · the desktop book is a table', () => {
  it('puts every value in a cell under its header, a band for each month', () => {
    render(ui());
    const table = screen.getByRole('table', { name: 'Team rounds' });
    expect([...table.querySelectorAll('[role="columnheader"]')].map((h) => h.textContent)).toEqual(['Date', 'Player', 'Course', 'Tees', 'Type', 'Greens', 'Putts', 'Score', 'To par']);
    const first = PREVIEW_TEAM_ROUNDS.rounds.list[0]!;
    // Two players posted on Oct 12: inside a day the rounds run by player, A to Z, so Eli Brooks' 75 is above Jonah Okafor's 72.
    expect(first.player).toBe('Eli Brooks');
    const row = firstRow().closest('[role="row"]')!;
    expect([...row.querySelectorAll('[role="cell"]')].map((c) => c.textContent)).toEqual(['Oct 12', expect.stringContaining(first.player), first.course, 'Blue tees', 'Qualifier', expect.stringMatching(/^\d+ of 18$/), expect.stringMatching(/^\d+$/), '75', '+33 over par']);
    expect(screen.getByRole('heading', { level: 3, name: 'October 2026' })).toBeTruthy();
    // No stretched phone list beside it.
    expect(document.querySelector('.ch-lgr')).toBeNull();
  });
});

describe('Team rounds · a row is a push (A13, A14)', () => {
  it('a finger landing on a row fetches its review whole, once; opening it is silent', () => {
    resetPrefetchTabsForTests();
    hapticSpy.mockClear();
    const prefetch = vi.fn();
    const appRouter = { prefetch, push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn() } as unknown as NonNullable<ContextType<typeof AppRouterContext>>;
    render(<AppRouterContext.Provider value={appRouter}>{ui()}</AppRouterContext.Provider>);
    const a = firstRow();
    fireEvent.pointerDown(a);
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(prefetch).toHaveBeenCalledWith(a.getAttribute('href'), { kind: PrefetchKind.FULL });
    fireEvent.click(a, { button: 0 });
    expect(hapticSpy).not.toHaveBeenCalled();
  });
});

describe('Team rounds · a row says where it came from', () => {
  it('the review link carries from=rounds, so a reload names Back on the server render', () => {
    render(ui());
    expect(firstRow().getAttribute('href')).toMatch(/\/rounds\/[^?]+\?from=rounds$/);
  });
});

describe('Team rounds · the Events tab opens where it says (approved design A)', () => {
  const data = previewTeamRounds('loaded');
  const latest = data.events[0]!;

  it('I-24: Back from a round marks its row once and puts the focus on it, and a later visit marks nothing', async () => {
    const round = latest.board[1]!.rounds[0]!;
    // Opened, then the menu's Rounds: no Back, so nothing is marked.
    noteOpenedFromLibrary(round.roundId);
    const menu = render(ui(data, 'events'));
    await new Promise((r) => setTimeout(r, 80));
    expect(document.querySelector('[data-ch-back]')).toBeNull();
    menu.unmount();
    noteOpenedFromLibrary(round.roundId);
    window.dispatchEvent(new PopStateEvent('popstate'));
    const { unmount } = render(ui(data, 'events'));
    await waitFor(() => expect(document.querySelectorAll('[data-ch-back]')).toHaveLength(1));
    const row = document.querySelector<HTMLElement>('[data-ch-back]')!;
    expect(row.textContent).toContain(latest.board[1]!.player);
    expect(document.activeElement?.getAttribute('href')).toBe(`/golf/dashboard/rounds/${round.roundId}?from=rounds`);
    await waitFor(() => expect(document.querySelector('[data-ch-back]')).toBeNull(), { timeout: 3000 });
    unmount();
    render(ui(data, 'events'));
    await new Promise((r) => setTimeout(r, 80));
    expect(document.querySelector('[data-ch-back]')).toBeNull();
  });

  it('Back from a waiting correction comes back to that row, not to the same round on a board', async () => {
    const entry = latest.board[1]!;
    const round = entry.rounds[0]!;
    const waiting = Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, roundId: i === 6 ? round.roundId : `r${i}`, playerId: entry.playerId, player: entry.player, date: '2026-10-01', course: 'Pines', hole: i + 1, scoreBefore: 4, scoreAfter: 5 }));
    const withWaiting = { ...data, corrections: waiting } as typeof data;
    // The page's own scope, as the shell gives it, so what was open is kept.
    markAppRunning();
    const kept = () => <RouteScope.Provider value="rounds">{ui(withWaiting, 'events')}</RouteScope.Provider>;
    const { unmount } = render(kept());
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    fireEvent.click(document.querySelector(`.ch-trl-waiting a[href*="${round.roundId}"]`)!);
    expect(openedFromLibrary(round.roundId)).toBe(true);
    unmount();
    window.dispatchEvent(new PopStateEvent('popstate'));
    render(kept());
    expect(screen.getByRole('button', { name: 'Show fewer' })).toBeTruthy();
    await waitFor(() => expect(document.querySelector('[data-ch-back]')).not.toBeNull());
    expect(document.querySelector('[data-ch-back]')!.closest('.ch-trl-waiting')).not.toBeNull();
    expect(document.activeElement?.closest('.ch-trl-waiting')).not.toBeNull();
  });

  it('a right click on a round offers Open round and Scorecard, for that round', async () => {
    const was = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...was(q), matches: q.includes('hover: hover'), addEventListener: () => {}, removeEventListener: () => {} })) as typeof window.matchMedia;
    render(ui(data, 'events'));
    const round = latest.board[0]!.rounds[0]!;
    fireEvent.contextMenu(document.querySelector(`a[href*="${round.roundId}"]`)!);
    const menu = await screen.findByRole('menu');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Open round', 'Scorecard']);
    expect(items.map((i) => i.getAttribute('href'))).toEqual([`/golf/dashboard/rounds/${round.roundId}?from=rounds`, `/golf/dashboard/rounds/${round.roundId}?from=rounds#ch-rcard`]);
    window.matchMedia = was;
  });

  it('an earlier event shows its leading three, and opens in place to its board and its page', () => {
    render(ui(data, 'events'));
    const event = data.events[1]!;
    const row = screen.getByRole('button', { name: new RegExp(`^${event.name}`) });
    for (const e of event.board.slice(0, 3)) expect(row.textContent).toContain(e.player);
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById(row.getAttribute('aria-controls')!)!.hasAttribute('inert')).toBe(true);
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    const panel = document.getElementById(row.getAttribute('aria-controls')!)!;
    expect(panel.hasAttribute('inert')).toBe(false);
    expect(within(panel).getByRole('link', { name: 'Open the event' }).getAttribute('href')).toBe(event.href);
    expect(within(panel).getByRole('table', { name: `${event.name} leaderboard, team order` })).toBeTruthy();
  });

  it('“All N days” opens the Practice tab with the focus on the switch', async () => {
    render(ui(data, 'events'));
    fireEvent.click(screen.getByRole('button', { name: /^All \d+ days$/ }));
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Practice'));
    expect(screen.getByRole('radio', { name: 'Practice' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getAllByText((_, el) => el?.tagName === 'P' && el.textContent === 'Season totals only include complete 18-hole scores from the current roster.').length).toBeGreaterThan(0);
  });
});
